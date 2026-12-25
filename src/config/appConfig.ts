import type {
  ActionPreset,
  ActionType,
  AnimalArchetype,
  BackgroundPreset,
  CameraShotPreset,
  CharacterArchetype,
  CharacterConfig,
  CharacterFilterId,
  CreditWalletState,
  CustomRigModel,
  EmotionCategory,
  MemeSfxPreset,
  MemeSfxType,
  PlanDefinition,
  PropPreset,
  PropType,
  ReactionPreset,
  ReactionType,
  RealOutfitId,
  RealOutfitPreset,
  ViralTemplatePreset,
  VoiceEffectPreset,
  VoiceEffectType,
} from '../types/talk3d';

/**
 * Configurable product brand identity.
 * Update APP_NAME or APP_TAGLINE here to rebrand the entire application.
 */
export const APP_CONFIG = {
  APP_NAME: 'TALK3D',
  APP_TAGLINE: 'Your Voice. Your Character. Your Video.',
  MAX_RECORDING_SECONDS: 60,
  DEFAULT_ASPECT_RATIO: '9:16' as const,
};

export const ANIMAL_ARCHETYPES: ReadonlySet<AnimalArchetype> = new Set<AnimalArchetype>([
  'rooster',
  'hen',
  'goat',
  'parrot',
  'mouse',
  'cat',
  'cow',
  'dog',
  'monkey',
  'lion',
  'elephant',
  'frog',
  'snake',
  'donkey',
  'panda',
  'snake-hero',
  'monkey-hero',
]);

export function isAnimalArchetype(archetype: CharacterArchetype): archetype is AnimalArchetype {
  return ANIMAL_ARCHETYPES.has(archetype as AnimalArchetype);
}

export const REACTION_PRESETS: ReactionPreset[] = [
  {
    id: 'funny',
    label: 'Funny',
    hindiLabel: 'मजेदार',
    baseEmotion: 'funny',
    accentColor: '#F97316',
    shortDesc: 'Goofy brow wiggles, wide grin & bouncy comedy energy',
  },
  {
    id: 'sad',
    label: 'Sad',
    hindiLabel: 'उदास',
    baseEmotion: 'sad',
    accentColor: '#3B82F6',
    shortDesc: 'Droopy posture, watery eyes & gentle falling tears',
  },
  {
    id: 'laughing',
    label: 'Laughing',
    hindiLabel: 'हंसी',
    baseEmotion: 'funny',
    accentColor: '#EAB308',
    shortDesc: 'Head-back belly laugh, squinty eyes & golden sparks',
  },
  {
    id: 'crying',
    label: 'Crying',
    hindiLabel: 'रोना',
    baseEmotion: 'sad',
    accentColor: '#2563EB',
    shortDesc: 'Heavy 3D tear stream, quivering jaw & sobbing shakes',
  },
  {
    id: 'angry',
    label: 'Angry',
    hindiLabel: 'गुस्सा',
    baseEmotion: 'angry',
    accentColor: '#DC2626',
    shortDesc: 'Furrowed scowl, rising steam puffs & fiery stomps',
  },
  {
    id: 'love',
    label: 'Love',
    hindiLabel: 'प्यार',
    baseEmotion: 'love',
    accentColor: '#EC4899',
    shortDesc: 'Rosy blush, orbiting 3D pink hearts & shy tilts',
  },
  {
    id: 'shocked',
    label: 'Shocked',
    hindiLabel: 'हैरान',
    baseEmotion: 'shocked',
    accentColor: '#F59E0B',
    shortDesc: 'Wide popping eyes, jaw-drop gasp & crackling bolts',
  },
  {
    id: 'scared',
    label: 'Scared',
    hindiLabel: 'डरा हुआ',
    baseEmotion: 'shocked',
    accentColor: '#0EA5E9',
    shortDesc: 'Shivering jitters, darting eyes & nervous sweat drops',
  },
  {
    id: 'party',
    label: 'Party',
    hindiLabel: 'मस्ती',
    baseEmotion: 'funny',
    accentColor: '#8B5CF6',
    shortDesc: 'Rhythmic dance groove, joyful bounce & floating confetti',
  },
  {
    id: 'sleepy',
    label: 'Sleepy',
    hindiLabel: 'नींद',
    baseEmotion: 'sad',
    accentColor: '#6366F1',
    shortDesc: 'Half-closed droopy lids, slow nods & dreamy bubbles',
  },
];

export function getReactionPreset(reaction: ReactionType): ReactionPreset {
  return REACTION_PRESETS.find((r) => r.id === reaction) ?? REACTION_PRESETS[0];
}

export function getBaseEmotionForReaction(reaction: ReactionType): EmotionCategory {
  return getReactionPreset(reaction).baseEmotion;
}

export const ACTION_PRESETS: ActionPreset[] = [
  {
    id: 'stand',
    label: 'Stand',
    hindiLabel: 'खड़े होकर',
    shortDesc: 'Natural standing pose with expressive talking gestures',
  },
  {
    id: 'sit',
    label: 'Sit',
    hindiLabel: 'बैठकर',
    shortDesc: 'Sits comfortably on a 3D studio stool while talking',
  },
  {
    id: 'standup',
    label: 'Sit & Rise',
    hindiLabel: 'उठना-बैठना',
    shortDesc: 'Dynamic sit-to-stand rising motion while speaking',
  },
  {
    id: 'walk',
    label: 'Walk',
    hindiLabel: 'चलते-चलते',
    shortDesc: 'Full bipedal walk cycle with arm swing & moving ground feel',
  },
  {
    id: 'run',
    label: 'Run',
    hindiLabel: 'दौड़ना',
    shortDesc: 'Fast energetic running stride with forward lean',
  },
  {
    id: 'dance',
    label: 'Dance',
    hindiLabel: 'नाचना',
    shortDesc: 'Rhythmic full-body groove with hips, knees & raised hands',
  },
  {
    id: 'wave',
    label: 'Wave',
    hindiLabel: 'नमस्ते/हाय',
    shortDesc: 'Friendly high hand-wave & welcoming greeting gesture',
  },
  {
    id: 'jump',
    label: 'Jump',
    hindiLabel: 'कूदना',
    shortDesc: 'Joyful springy jumps with arms thrown skyward',
  },
  {
    id: 'work-dig',
    label: 'Dig / Farm',
    hindiLabel: 'खुदाई / खेती',
    shortDesc: 'Two-hand or grip downward digging motion for Spade/Sickle scenes',
    requiresSubscription: true,
  },
  {
    id: 'work-chop',
    label: 'Chop / Hammer',
    hindiLabel: 'काटना / ठोकना',
    shortDesc: 'Overhead strike swing built for Axe, Hammer & Wrench tools',
    requiresSubscription: true,
  },
  {
    id: 'work-sweep',
    label: 'Sweep Floor',
    hindiLabel: 'झाड़ू लगाना',
    shortDesc: 'Side-to-side sweeping action matched for Broom tool scenes',
    requiresSubscription: true,
  },
  {
    id: 'work-cook',
    label: 'Cook / Stir',
    hindiLabel: 'खाना पकाना',
    shortDesc: 'Circular ladle stirring gesture for home kitchen & chai stall',
    requiresSubscription: true,
  },
  {
    id: 'work-swing',
    label: 'Cricket / Hit',
    hindiLabel: 'बल्ला / शॉट',
    shortDesc: 'Energetic bat swing & follow-through pose while talking',
    requiresSubscription: true,
  },
  {
    id: 'lie-relax',
    label: 'Charpai Relax',
    hindiLabel: 'चारपाई/पलंग आराम',
    shortDesc: 'Reclined relaxed sit/rest pose tailored for 3D Charpai & Palang scenes',
    requiresSubscription: true,
  },
  {
    id: 'drive',
    label: 'Drive / Ride',
    hindiLabel: 'गाड़ी चलाना',
    shortDesc: 'Seated steering & handlebar grip with smooth engine vibration for Bike, Car & Tractor',
    requiresSubscription: true,
  },
  {
    id: 'sip-drink',
    label: 'Sip Chai/Coffee',
    hindiLabel: 'चाय/कॉफ़ी पीना',
    shortDesc: 'Lifts cup smoothly for natural sips while seated or chatting in cafe & dhaba scenes',
  },
  {
    id: 'use-phone',
    label: 'Use Phone',
    hindiLabel: 'फ़ोन देखना',
    shortDesc: 'Looks at phone with scrolling thumb motion and natural head glances',
  },
  {
    id: 'type-laptop',
    label: 'Laptop Typing',
    hindiLabel: 'लैपटॉप टाइपिंग',
    shortDesc: 'Seated rhythmic typing hands ideal for Modern Office & Podcast desks',
  },
  {
    id: 'clap',
    label: 'Clap / Cheer',
    hindiLabel: 'ताली बजाना',
    shortDesc: 'Energetic celebratory clapping palms with happy bounce',
  },
  {
    id: 'facepalm',
    label: 'Facepalm',
    hindiLabel: 'माथा पकड़ना',
    shortDesc: 'Hilarious comedy reaction hand-to-forehead shake',
  },
  {
    id: 'point-explain',
    label: 'Point & Explain',
    hindiLabel: 'समझाना',
    shortDesc: 'Expressive teaching & podcast debate hand-pointing gesture',
  },
];

export function isSeatedActionType(action?: ActionType | null): boolean {
  return action === 'sit' || action === 'lie-relax' || action === 'type-laptop';
}

export function getActionPreset(action: ActionType): ActionPreset {
  return ACTION_PRESETS.find((a) => a.id === action) ?? ACTION_PRESETS[0];
}

export const CAMERA_SHOT_PRESETS: CameraShotPreset[] = [
  { id: 'closeup', label: 'Close-Up', hindiLabel: 'चेहरा पास' },
  { id: 'medium', label: 'Medium', hindiLabel: 'आधा' },
  { id: 'fullbody', label: 'Full Body', hindiLabel: 'पूरा शरीर' },
  { id: 'dynamic', label: 'Dynamic', hindiLabel: 'ऑटो कैमरा' },
];

export const VOICE_EFFECT_PRESETS: VoiceEffectPreset[] = [
  { id: 'original', label: 'Original', hindiLabel: 'असली आवाज़', playbackRate: 1.0 },
  { id: 'cute', label: 'Cute Kid', hindiLabel: 'प्यारी', playbackRate: 1.15 },
  { id: 'cartoon', label: 'Cartoon', hindiLabel: 'कार्टून', playbackRate: 1.28 },
  { id: 'chipmunk', label: 'Chipmunk', hindiLabel: 'तेज़/चूहा', playbackRate: 1.44 },
  { id: 'deep', label: 'Deep Bass', hindiLabel: 'भारी/शेर', playbackRate: 0.78 },
];

export function getVoiceEffectPreset(effect: VoiceEffectType): VoiceEffectPreset {
  return VOICE_EFFECT_PRESETS.find((v) => v.id === effect) ?? VOICE_EFFECT_PRESETS[0];
}

export const PROP_PRESETS: PropPreset[] = [
  { id: 'none', label: 'None', hindiLabel: 'कोई नहीं', category: 'wearable' },
  { id: 'sunglasses', label: 'Thug Shades', hindiLabel: 'काला चश्मा', category: 'wearable' },
  { id: 'crown', label: 'Royal Crown', hindiLabel: 'ताज', category: 'wearable', requiresSubscription: true },
  { id: 'cap', label: 'Swag Cap', hindiLabel: 'टोपी', category: 'wearable' },
  { id: 'news-mic', label: 'News Mic', hindiLabel: 'न्यूज़ माइक', category: 'hand-tool' },
  { id: 'chai-cup', label: 'Chai Cup', hindiLabel: 'चाय का कप', category: 'hand-tool' },
  { id: 'spade-fawda', label: 'Spade · Fawda', hindiLabel: 'फावड़ा', category: 'hand-tool', recommendedAction: 'work-dig', requiresSubscription: true },
  { id: 'sickle-hasia', label: 'Sickle · Hasia', hindiLabel: 'हँसिया', category: 'hand-tool', recommendedAction: 'work-dig', requiresSubscription: true },
  { id: 'wood-axe', label: 'Wood Axe', hindiLabel: 'कुल्हाड़ी', category: 'hand-tool', recommendedAction: 'work-chop', requiresSubscription: true },
  { id: 'hammer', label: 'Hammer', hindiLabel: 'हथौड़ा', category: 'hand-tool', recommendedAction: 'work-chop', requiresSubscription: true },
  { id: 'broom-jhadu', label: 'Broom · Jhadu', hindiLabel: 'झाड़ू', category: 'hand-tool', recommendedAction: 'work-sweep', requiresSubscription: true },
  { id: 'cooking-ladle', label: 'Cooking Ladle', hindiLabel: 'करछुल', category: 'hand-tool', recommendedAction: 'work-cook', requiresSubscription: true },
  { id: 'cricket-bat', label: 'Cricket Bat', hindiLabel: 'क्रिकेट बल्ला', category: 'hand-tool', recommendedAction: 'work-swing', requiresSubscription: true },
  { id: 'walking-stick', label: 'Desi Lathi', hindiLabel: 'लाठी', category: 'hand-tool', recommendedAction: 'walk', requiresSubscription: true },
  { id: 'doctor-kit', label: 'Doctor Case', hindiLabel: 'डॉक्टर बैग', category: 'hand-tool', recommendedAction: 'stand', requiresSubscription: true },
  { id: 'wrench-pana', label: 'Steel Wrench', hindiLabel: 'पाना', category: 'hand-tool', recommendedAction: 'work-chop', requiresSubscription: true },
];

export function getPropPreset(prop: PropType): PropPreset {
  return PROP_PRESETS.find((p) => p.id === prop) ?? PROP_PRESETS[0];
}

export const MEME_SFX_PRESETS: MemeSfxPreset[] = [
  { id: 'laugh', label: 'Laugh Track', hindiLabel: 'हंसी', durationSec: 1.45 },
  { id: 'vine-boom', label: 'Vine Boom', hindiLabel: 'धमाका', durationSec: 1.1 },
  { id: 'sad-violin', label: 'Sad Violin', hindiLabel: 'उदास धुन', durationSec: 2.1 },
  { id: 'drum-roll', label: 'Drum Roll', hindiLabel: 'ड्रम रोल', durationSec: 1.4 },
  { id: 'scratch', label: 'Record Scratch', hindiLabel: 'अरे रुको!', durationSec: 0.7 },
  { id: 'airhorn', label: 'Party Horn', hindiLabel: 'पार्टी हॉर्न', durationSec: 1.1 },
];

export function getMemeSfxPreset(sfx: MemeSfxType): MemeSfxPreset {
  return MEME_SFX_PRESETS.find((m) => m.id === sfx) ?? MEME_SFX_PRESETS[0];
}

export const VIRAL_TEMPLATES: ViralTemplatePreset[] = [
  {
    id: 'breaking-news',
    title: 'Breaking News Reporter',
    hindiTitle: 'ब्रेकिंग न्यूज़ रिपोर्टर',
    tagline: 'LIVE red news ticker + 3D reporter mic on ANY model!',
    suggestedScript: 'ताज़ा ख़बर! मोहल्ले में आज फिर लाइट चली गई और सभी ने किया बड़ा ऐलान!',
    reaction: 'shocked',
    action: 'stand',
    prop: 'news-mic',
    cameraShot: 'medium',
    backgroundId: 'cartoon-studio',
    musicMood: 'dramatic',
    subtitleStyle: 'karaoke',
    overlay: {
      mode: 'breaking-news',
      headline: 'BREAKING NEWS · ताज़ा ख़बर: आज की सबसे बड़ी कॉमेडी रिपोर्ट LIVE!',
      subline: 'LIVE 24×7',
    },
  },
  {
    id: 'comedy-fight',
    title: '2-Model Comedy Fight',
    hindiTitle: '2-मॉडल कॉमेडी फाइट',
    tagline: 'Any two 3D characters arguing & reacting on the same screen!',
    suggestedScript: 'अरे भाई, मेरा खाना क्यों खाया? — अरे मैं तो बस थोड़ा सा टेस्ट कर रहा था!',
    reaction: 'angry',
    action: 'stand',
    prop: 'sunglasses',
    cameraShot: 'medium',
    backgroundId: 'funny-comic',
    musicMood: 'comedy',
    subtitleStyle: 'karaoke',
    overlay: { mode: 'none', headline: '' },
    duet: {
      enabled: true,
      partnerReaction: 'laughing',
      partnerAction: 'wave',
      partnerProp: 'crown',
      speakerMode: 'auto-alternate',
      turnIntervalSec: 2.8,
    },
  },
  {
    id: 'thug-life',
    title: 'Thug Life Swag',
    hindiTitle: 'ठग लाइफ स्वैग',
    tagline: 'Black shades + full-body dance + dynamic auto-camera on ANY model!',
    suggestedScript: 'हमसे पंगा मत लेना बॉस, अपनी एंट्री ही वायरल हो जाती है!',
    reaction: 'party',
    action: 'dance',
    prop: 'sunglasses',
    cameraShot: 'dynamic',
    backgroundId: 'neon-stage',
    musicMood: 'comedy',
    subtitleStyle: 'bold-reel',
    overlay: {
      mode: 'shayari-card',
      headline: 'SWAG MODE ON 🔥',
    },
  },
  {
    id: 'chai-shayari',
    title: 'Chai Pe Shayari',
    hindiTitle: 'चाय और शायरी',
    tagline: 'Sitting on stool with hot 3D chai cup + karaoke lyrics on ANY model!',
    suggestedScript: 'सुबह की गरमा-गरम चाय और सच्चे दोस्त मिल जाएं, तो ज़िंदगी स्वर्ग बन जाती है!',
    reaction: 'love',
    action: 'sit',
    prop: 'chai-cup',
    cameraShot: 'medium',
    backgroundId: 'romantic-glow',
    musicMood: 'romantic',
    subtitleStyle: 'karaoke',
    overlay: {
      mode: 'shayari-card',
      headline: '☕ चाय पे चर्चा · शायरी',
    },
  },
  {
    id: 'sad-status',
    title: 'Viral Sad Status',
    hindiTitle: 'सैड स्टेटस मोड',
    tagline: 'Rainy night backdrop + crying reaction + soft piano on ANY model!',
    suggestedScript: 'कुछ लोग बदलते नहीं, बस उनके असली चेहरे वक्त के साथ सामने आ जाते हैं...',
    reaction: 'crying',
    action: 'sit',
    prop: 'none',
    cameraShot: 'closeup',
    backgroundId: 'sad-rain',
    musicMood: 'sad',
    subtitleStyle: 'karaoke',
    overlay: {
      mode: 'sad-status',
      headline: '💔 दिल की बात...',
    },
  },
  {
    id: 'coffee-shop-gossip',
    title: 'Coffee Shop Gossip',
    hindiTitle: 'कॉफ़ी शॉप गपशप',
    tagline: 'Cozy cafe table · 2 models sitting with warm steaming cups & ambience!',
    suggestedScript: 'अरे यार सच बताओ, कल ऑफिस में असली क्या हुआ था? कॉफ़ी ठंडी हो रही है!',
    reaction: 'funny',
    action: 'sip-drink',
    prop: 'chai-cup',
    cameraShot: 'medium',
    backgroundId: 'coffee-shop',
    musicMood: 'romantic',
    subtitleStyle: 'karaoke',
    overlay: { mode: 'none', headline: '' },
    duet: {
      enabled: true,
      partnerReaction: 'shocked',
      partnerAction: 'sit',
      partnerProp: 'none',
      speakerMode: 'auto-alternate',
      turnIntervalSec: 2.8,
    },
  },
  {
    id: 'podcast-debate',
    title: 'Viral Podcast Debate',
    hindiTitle: 'पॉडकास्ट बहस',
    tagline: 'Neon podcast desk with twin boom mics & speaker auto-cut camera!',
    suggestedScript: 'देखो भाई सीधा सवाल है — ज़िंदगी में पैसा ज़्यादा ज़रूरी है या सुकून?',
    reaction: 'angry',
    action: 'point-explain',
    prop: 'none',
    cameraShot: 'medium',
    backgroundId: 'podcast-studio',
    musicMood: 'dramatic',
    subtitleStyle: 'bold-reel',
    overlay: { mode: 'none', headline: '' },
    duet: {
      enabled: true,
      partnerReaction: 'laughing',
      partnerAction: 'sit',
      partnerProp: 'none',
      speakerMode: 'auto-alternate',
      turnIntervalSec: 2.6,
    },
  },
  {
    id: 'train-comedy',
    title: 'Train Window Comedy',
    hindiTitle: 'ट्रेन सीट कॉमेडी',
    tagline: 'Moving outdoor scenery outside the train window with funny banter!',
    suggestedScript: 'भाई ये सीट मेरी है विंडो वाली! — अरे टिकट देखो, मैं पहले आया हूँ!',
    reaction: 'funny',
    action: 'sit',
    prop: 'none',
    cameraShot: 'medium',
    backgroundId: 'train-seat',
    musicMood: 'comedy',
    subtitleStyle: 'karaoke',
    overlay: { mode: 'none', headline: '' },
    duet: {
      enabled: true,
      partnerReaction: 'shocked',
      partnerAction: 'stand',
      partnerProp: 'sunglasses',
      speakerMode: 'auto-alternate',
      turnIntervalSec: 2.6,
    },
  },
  {
    id: 'dhaba-adda',
    title: 'Desi Dhaba Adda',
    hindiTitle: 'देसी ढाबा अड्डा',
    tagline: 'Evening fairy lights, rustic bench & steel thali with friendly banter!',
    suggestedScript: 'ओ छोटू, दो गरम चाय और तड़का दाल लगा दे! आज तो पूरी रात चर्चा चलेगी!',
    reaction: 'laughing',
    action: 'sit',
    prop: 'chai-cup',
    cameraShot: 'medium',
    backgroundId: 'desi-dhaba',
    musicMood: 'comedy',
    subtitleStyle: 'bold-reel',
    overlay: { mode: 'none', headline: '' },
    duet: {
      enabled: true,
      partnerReaction: 'party',
      partnerAction: 'clap',
      partnerProp: 'none',
      speakerMode: 'auto-alternate',
      turnIntervalSec: 2.8,
    },
  },
  {
    id: 'office-meeting',
    title: 'Modern Office Drama',
    hindiTitle: 'ऑफिस मीटिंग ड्रामा',
    tagline: 'Boss standing vs employee typing at laptop in front of city skyline!',
    suggestedScript: 'सर मैंने रिपोर्ट पूरी बना ली है! — तो फिर मेल क्यों नहीं आया अब तक?',
    reaction: 'shocked',
    action: 'type-laptop',
    prop: 'none',
    cameraShot: 'medium',
    backgroundId: 'modern-office',
    musicMood: 'dramatic',
    subtitleStyle: 'karaoke',
    overlay: { mode: 'none', headline: '' },
    duet: {
      enabled: true,
      partnerReaction: 'angry',
      partnerAction: 'point-explain',
      partnerProp: 'sunglasses',
      speakerMode: 'auto-alternate',
      turnIntervalSec: 2.7,
    },
  },
];

export interface LightingMoodPreset {
  id: 'auto' | 'day' | 'sunset' | 'cozy' | 'neon' | 'studio';
  label: string;
  hindiLabel: string;
  hemiSky: number;
  hemiGround: number;
  hemiInt: number;
  keyColor: number;
  keyInt: number;
  fillColor: number;
  fillInt: number;
  rimColor: number;
  rimInt: number;
}

export const LIGHTING_MOOD_PRESETS: LightingMoodPreset[] = [
  {
    id: 'auto',
    label: 'Auto',
    hindiLabel: 'सीन के हिसाब से',
    hemiSky: 0xdbeafe,
    hemiGround: 0x334155,
    hemiInt: 0.88,
    keyColor: 0xfff4e6,
    keyInt: 1.9,
    fillColor: 0xffe4e6,
    fillInt: 0.55,
    rimColor: 0x93c5fd,
    rimInt: 1.2,
  },
  {
    id: 'day',
    label: 'Day',
    hindiLabel: 'दिन की धूप',
    hemiSky: 0xe0f2fe,
    hemiGround: 0x64748b,
    hemiInt: 1.05,
    keyColor: 0xffffff,
    keyInt: 2.15,
    fillColor: 0xbae6fd,
    fillInt: 0.65,
    rimColor: 0xfef9c3,
    rimInt: 0.95,
  },
  {
    id: 'sunset',
    label: 'Sunset',
    hindiLabel: 'शाम गोल्डन',
    hemiSky: 0xfed7aa,
    hemiGround: 0x451a03,
    hemiInt: 0.82,
    keyColor: 0xfb923c,
    keyInt: 2.05,
    fillColor: 0xfda4af,
    fillInt: 0.55,
    rimColor: 0xfde047,
    rimInt: 1.35,
  },
  {
    id: 'cozy',
    label: 'Cozy',
    hindiLabel: 'गर्म कैफ़े',
    hemiSky: 0xfef3c7,
    hemiGround: 0x451a03,
    hemiInt: 0.78,
    keyColor: 0xfcd34d,
    keyInt: 1.85,
    fillColor: 0xfed7aa,
    fillInt: 0.52,
    rimColor: 0xf59e0b,
    rimInt: 1.1,
  },
  {
    id: 'neon',
    label: 'Neon',
    hindiLabel: 'नाइट नियॉन',
    hemiSky: 0x818cf8,
    hemiGround: 0x0f172a,
    hemiInt: 0.72,
    keyColor: 0xf472b6,
    keyInt: 1.65,
    fillColor: 0x22d3ee,
    fillInt: 0.85,
    rimColor: 0x38bdf8,
    rimInt: 1.75,
  },
  {
    id: 'studio',
    label: 'Studio',
    hindiLabel: 'क्लीन स्टूडियो',
    hemiSky: 0xf1f5f9,
    hemiGround: 0x334155,
    hemiInt: 0.95,
    keyColor: 0xfffbeb,
    keyInt: 2.0,
    fillColor: 0xe2e8f0,
    fillInt: 0.7,
    rimColor: 0x93c5fd,
    rimInt: 1.25,
  },
];

const AUTO_SCENE_LIGHTING_MAP: Record<string, LightingMoodPreset['id']> = {
  'coffee-shop': 'cozy',
  'desi-dhaba': 'cozy',
  'tea-stall': 'sunset',
  'restaurant-dinner': 'cozy',
  'living-sofa': 'cozy',
  'home-interior': 'cozy',
  'podcast-studio': 'neon',
  'neon-stage': 'neon',
  'talk-show': 'neon',
  'rooftop-evening': 'sunset',
  'temple-courtyard': 'sunset',
  'golden-beach': 'sunset',
  'park-bench': 'day',
  'modern-office': 'day',
  'train-seat': 'day',
  'village-farm': 'day',
  'jungle-river': 'day',
  'market-street': 'day',
  'school-classroom': 'day',
};

export function resolveLightingMoodParams(
  backgroundId?: string | null,
  mood: LightingMoodPreset['id'] = 'auto'
): LightingMoodPreset {
  const effectiveId: LightingMoodPreset['id'] =
    mood === 'auto' ? (backgroundId && AUTO_SCENE_LIGHTING_MAP[backgroundId]) || 'studio' : mood;
  return LIGHTING_MOOD_PRESETS.find((p) => p.id === effectiveId) ?? LIGHTING_MOOD_PRESETS[0];
}

export const EMOTION_CATEGORIES: Array<{ id: CharacterFilterId; label: string }> = [
  { id: 'all', label: 'All (43)' },
  { id: 'style-stars', label: 'Style Stars · प्रीमियम (6)' },
  { id: 'animal', label: 'Animals · जानवर (17)' },
  { id: 'human', label: 'Humans · इंसान (26)' },
  { id: 'funny', label: 'Funny · मजेदार' },
  { id: 'sad', label: 'Sad · उदास' },
  { id: 'angry', label: 'Angry · गुस्सा' },
  { id: 'love', label: 'Love · प्यार' },
  { id: 'shocked', label: 'Shocked · हैरान' },
];

export const CHARACTERS: CharacterConfig[] = [
  // ===================== SIGNATURE ORIGINAL 3D CARTOON HERO =====================
  {
    id: 'veer-hero',
    name: 'Veer',
    emotion: 'funny',
    defaultReaction: 'funny',
    archetype: 'veer',
    speciesGroup: 'human',
    emotionLabel: 'Cartoon Hero · वीर',
    tagline: 'Original TALK3D hero — sculpted 11-lock hair, coral bomber jacket, neck headphones & air-bubble sneakers',
    description:
      'Signature stylized 3D cartoon human hero built 100% in code with tapered sculpted jawline, glossy blinkable eyes, true viseme lip-sync lips/teeth/tongue, layered techwear bomber, smartwatch, and 5-finger articulated hands.',
    featured: true,
    planTier: 'free',
    accentColor: '#FF5A36',
    stageBackdrop: 'linear-gradient(155deg, #0B1228 0%, #1E293B 45%, #FF5A36 100%)',
    skinColor: '#D8956E',
    outfitColor: '#FF5A36',
    outfitAccent: '#172038',
    hairColor: '#191213',
    eyeColor: '#522914',
    cheekColor: '#D45B52',
    searchKeywords: [
      'veer',
      'वीर',
      'hero',
      'cartoon',
      'unique',
      'bomber',
      'headphones',
      'creator',
      'boy',
      'man',
      'human',
      'इंसान',
      'talk3d',
      'street',
    ],
  },
  {
    id: 'meera-hero',
    name: 'Meera',
    emotion: 'love',
    defaultReaction: 'love',
    archetype: 'meera',
    speciesGroup: 'human',
    emotionLabel: 'Indian Hero · मीरा',
    tagline: 'Original Indian female hero — kajal eyes, bindi, maang-tikka, gajra bun, swinging jhumkas & zari lehenga',
    description:
      'Signature stylized 3D Indian female cartoon hero built 100% in code with soft heart-oval face, winged kajal eyes, crimson bindi, maang-tikka, jasmine gajra bun, animated swinging gold jhumkas, rani haar necklace, embroidered choli, flared pleated lehenga with zari border, diagonal dupatta pallu, bangles, and embroidered juttis.',
    featured: true,
    planTier: 'free',
    accentColor: '#E11D48',
    stageBackdrop: 'linear-gradient(155deg, #3B0764 0%, #9D174D 52%, #F59E0B 100%)',
    skinColor: '#E2A882',
    outfitColor: '#C2185B',
    outfitAccent: '#F59E0B',
    hairColor: '#161116',
    eyeColor: '#4A2511',
    cheekColor: '#F472B6',
    searchKeywords: [
      'meera',
      'मीरा',
      'indian',
      'female',
      'girl',
      'woman',
      'lady',
      'lehenga',
      'choli',
      'dupatta',
      'saree',
      'desi',
      'jhumka',
      'bindi',
      'gajra',
      'hero',
      'cartoon',
      'human',
      'इंसान',
      'महिला',
      'लड़की',
      'talk3d',
    ],
  },
  {
    id: 'bobo-panda',
    name: 'Bobo',
    emotion: 'funny',
    defaultReaction: 'funny',
    archetype: 'panda',
    speciesGroup: 'animal',
    emotionLabel: 'Panda Hero · बोबो',
    tagline: 'Original TALK3D animal hero — plush fur, wiggling ears, hinged talking jaw, hero scarf & bamboo pack',
    description:
      'Signature stylized 3D cartoon panda built 100% in code with soft plush fur textures, wide-open glossy Pixar eyes over velvety eye patches, articulated lower jaw lip-sync with teeth & tongue, red hero scarf with gold bell, bamboo sprout backpack, pink-pad paws, and grounded feet.',
    featured: true,
    planTier: 'free',
    accentColor: '#EF4444',
    stageBackdrop: 'linear-gradient(155deg, #0D1B14 0%, #1F4037 52%, #EF4444 100%)',
    skinColor: '#F7F3EA',
    outfitColor: '#EF4444',
    outfitAccent: '#14B8A6',
    hairColor: '#1D1E26',
    eyeColor: '#4E2A14',
    cheekColor: '#F472B6',
    searchKeywords: [
      'bobo',
      'बोबो',
      'panda',
      'पांडा',
      'animal',
      'जानवर',
      'cartoon',
      'hero',
      'cute',
      'bamboo',
      'bear',
      'भालू',
      'funny',
      'talk3d',
    ],
  },
  {
    id: 'naagraj-hero',
    name: 'Naagraj',
    emotion: 'funny',
    defaultReaction: 'funny',
    archetype: 'snake-hero',
    speciesGroup: 'animal',
    emotionLabel: 'Funny Snake · नागराज',
    tagline: 'Hilarious cartoon cobra — flaring hood, goofy mismatched eyes, silly fangs, flicking forked tongue & rattle tail',
    description:
      'Original funny stylized 3D cobra built 100% in code with iridescent diamond scales, coiled springy body, animated flaring hood with comedy spectacle marks, oversized expressive Pixar eyes, hinged jaw with goofy fangs, red bow tie, flicking forked tongue, and shaking rattle tail.',
    featured: true,
    planTier: 'free',
    accentColor: '#22C55E',
    stageBackdrop: 'linear-gradient(155deg, #052E16 0%, #166534 52%, #EAB308 100%)',
    skinColor: '#22C55E',
    outfitColor: '#EF4444',
    outfitAccent: '#FDE68A',
    hairColor: '#14532D',
    eyeColor: '#B45309',
    cheekColor: '#FB7185',
    searchKeywords: [
      'naagraj',
      'नागराज',
      'snake',
      'साँप',
      'सांप',
      'नाग',
      'cobra',
      'funny',
      'comedy',
      'animal',
      'जानवर',
      'hero',
      'cartoon',
      'talk3d',
    ],
  },
  {
    id: 'bantu-hero',
    name: 'Bantu',
    emotion: 'funny',
    defaultReaction: 'funny',
    archetype: 'monkey-hero',
    speciesGroup: 'animal',
    emotionLabel: 'Funny Monkey · बंटू',
    tagline: 'Cheeky cartoon monkey — wiggling round ears, heart mask, hair tuft, goofy jaw grin, orange vest & bouncy tail',
    description:
      'Original funny stylized 3D monkey built 100% in code with warm plush chocolate fur, peachy heart-shaped face mask, big wiggling ears, mischievous hair tuft, hinged talking jaw with bright grin teeth & tongue, orange comedy vest, blue shorts, seamless arms/legs, and bouncy curled tail.',
    featured: true,
    planTier: 'free',
    accentColor: '#F97316',
    stageBackdrop: 'linear-gradient(155deg, #431407 0%, #9A3412 52%, #FACC15 100%)',
    skinColor: '#7C4A26',
    outfitColor: '#F97316',
    outfitAccent: '#F4CAA0',
    hairColor: '#3B2314',
    eyeColor: '#451A03',
    cheekColor: '#F472B6',
    searchKeywords: [
      'bantu',
      'बंटू',
      'monkey',
      'बन्दर',
      'बंदर',
      'langoor',
      'funny',
      'comedy',
      'animal',
      'जानवर',
      'hero',
      'cartoon',
      'talk3d',
    ],
  },
  {
    id: 'krishna-hero',
    name: 'Krishna',
    emotion: 'love',
    defaultReaction: 'love',
    archetype: 'krishna',
    speciesGroup: 'human',
    emotionLabel: 'Lord Krishna · श्री कृष्ण',
    tagline: 'Radiant Lord Krishna — Megh-Shyam aura, rotating golden halo, peacock-feather Mukut, Pitambar dhoti & Bansuri flute',
    description:
      'Joyous stylized 3D Lord Krishna built 100% in code with luminous Megh-Shyam blue skin, clean Vaishnava tilak, rotating golden Prabhamandal halo, royal golden Mukut crown with iridescent Mor Pankh feather, curly locks, Vaijayanti garland, saffron Pitambar dhoti, flowing shawl, golden Bansuri flute, seamless arms, and payal anklets.',
    featured: true,
    planTier: 'free',
    accentColor: '#3B82F6',
    stageBackdrop: 'linear-gradient(155deg, #0F172A 0%, #1E3A8A 50%, #F59E0B 100%)',
    skinColor: '#4A90E2',
    outfitColor: '#F59E0B',
    outfitAccent: '#E11D48',
    hairColor: '#131624',
    eyeColor: '#2C1810',
    cheekColor: '#F472B6',
    searchKeywords: [
      'krishna',
      'कृष्णा',
      'कृष्ण',
      'kanha',
      'कान्हा',
      'god',
      'भगवान',
      'bhagwan',
      'bansuri',
      'flute',
      'mor pankh',
      'peacock',
      'mythology',
      'indian',
      'hero',
      'human',
      'talk3d',
    ],
  },
  {
    id: 'shiva-hero',
    name: 'Shiva',
    emotion: 'love',
    defaultReaction: 'love',
    archetype: 'shiva',
    speciesGroup: 'human',
    emotionLabel: 'Lord Shiva · भगवान शिव',
    tagline: 'Majestic Mahadev — Tripundra & Trinetra, crescent moon Jata, Ganga stream, Vasuki Nag, Trishul & Damru',
    description:
      'Sacred stylized 3D Lord Shiva built 100% in code with serene ash-blue Neelkanth skin, rotating icy-divine halo aura, Tripundra bhasma & glowing Trinetra, Jata top-knot with silver crescent moon & Ganga stream, coiled Vasuki cobra, Rudraksha mala, full floor-length tiger-stripe dhoti, Trishul with Damru, and universal live customization.',
    featured: true,
    planTier: 'free',
    accentColor: '#38BDF8',
    stageBackdrop: 'linear-gradient(155deg, #0B132B 0%, #1C2541 50%, #0EA5E9 100%)',
    skinColor: '#7DA8C9',
    outfitColor: '#D97706',
    outfitAccent: '#16A34A',
    hairColor: '#1E1B24',
    eyeColor: '#1E293B',
    cheekColor: '#93C5FD',
    searchKeywords: [
      'shiva',
      'शिव',
      'mahadev',
      'महादेव',
      'bholenath',
      'भोलेनाथ',
      'shankar',
      'शंकर',
      'trishul',
      'damru',
      'god',
      'भगवान',
      'mythology',
      'indian',
      'hero',
      'human',
      'talk3d',
    ],
  },
  {
    id: 'hanuman-hero',
    name: 'Hanuman',
    emotion: 'love',
    defaultReaction: 'love',
    archetype: 'hanuman',
    speciesGroup: 'human',
    emotionLabel: 'Lord Hanuman · श्री हनुमान जी',
    tagline: 'Mighty Bajrangbali — sindoori glow, golden halo, Mukut crown, marigold mala, saffron dhoti & golden Gada',
    description:
      'Heroic stylized 3D Lord Hanuman built 100% in code with radiant saffron-sindoori glow, rotating golden halo aura, crimson-gold tilak, royal Mukut crown, Kundal earrings, sacred Janeu thread, marigold mala, full floor-length saffron Pitambar dhoti, gleaming golden Gada mace, curved tail, and universal live customization.',
    featured: true,
    planTier: 'free',
    accentColor: '#F97316',
    stageBackdrop: 'linear-gradient(155deg, #431407 0%, #B45309 50%, #FACC15 100%)',
    skinColor: '#EA7327',
    outfitColor: '#F97316',
    outfitAccent: '#DC2626',
    hairColor: '#2B160C',
    eyeColor: '#3B1808',
    cheekColor: '#FB7185',
    searchKeywords: [
      'hanuman',
      'हनुमान',
      'bajrangbali',
      'बजरंगबली',
      'pawanputra',
      'maruti',
      'gada',
      'गदा',
      'god',
      'भगवान',
      'mythology',
      'indian',
      'hero',
      'human',
      'talk3d',
    ],
  },

  // ===================== 14 DETAILED 3D ANIMAL CHARACTERS =====================
  {
    id: 'nagu-snake',
    name: 'Nagu',
    emotion: 'funny',
    defaultReaction: 'funny',
    archetype: 'snake',
    speciesGroup: 'animal',
    emotionLabel: 'Snake · साँप',
    tagline: 'Cute coiled green 3D snake with golden belly scutes, smiling snout & talking tongue',
    description:
      'Adorable olive-green coiled 3D talking snake with scalloped golden-butter belly scutes, curled golden tail tip, wide smiling snout, glossy coral tongue, expressive amber eyes, and full lip-sync & reaction animations.',
    thumbnailUrl: '/assets/aistudio/cute-snake-3d-illustration-free-png_f0025e95.png',
    featured: true,
    planTier: 'free',
    accentColor: '#83B342',
    stageBackdrop: 'linear-gradient(155deg, #16260B 0%, #3F6212 52%, #84CC16 100%)',
    skinColor: '#83B342',
    outfitColor: '#F2B55A',
    outfitAccent: '#CC8438',
    hairColor: '#5C8A28',
    eyeColor: '#6E4514',
    cheekColor: '#EA8A7C',
    searchKeywords: ['snake', 'saamp', 'samp', 'naag', 'nag', 'nagu', 'साँप', 'सांप', 'नाग', 'cobra', 'serpent', 'reptile', 'animal', 'जानवर', 'cute', 'funny', '3d'],
  },
  {
    id: 'donkey-gadha',
    name: 'Bhola',
    emotion: 'funny',
    defaultReaction: 'laughing',
    archetype: 'donkey',
    speciesGroup: 'animal',
    emotionLabel: 'Donkey · गधा',
    tagline: 'Auto-rigged 3D textured donkey GLB with talking snout jaw, wagging ears, tail & props',
    description:
      'High-detail textured 3D bipedal donkey GLB auto-rigged with 22 real skeleton bones, smooth talking snout jaw lip-sync, expressive wagging ears and tail, full body actions, and hand-held prop support.',
    glbUrl: '/models/donkey.glb',
    featured: true,
    planTier: 'free',
    accentColor: '#64748B',
    stageBackdrop: 'linear-gradient(155deg, #1E293B 0%, #475569 52%, #0EA5E9 100%)',
    skinColor: '#94A3B8',
    outfitColor: '#E2E8F0',
    outfitAccent: '#475569',
    hairColor: '#334155',
    eyeColor: '#451A03',
    cheekColor: '#F472B6',
    searchKeywords: ['donkey', 'gadha', 'गधा', 'bhola', 'ass', 'mule', 'animal', 'जानवर', 'funny', 'comedy', 'glb', '3d'],
  },
  {
    id: 'raja-rooster',
    name: 'Raja',
    emotion: 'funny',
    defaultReaction: 'funny',
    archetype: 'rooster',
    speciesGroup: 'animal',
    emotionLabel: 'Rooster · मुर्गा',
    tagline: 'Bright red comb, talking golden beak, flapping wings & glossy emerald tail',
    description:
      'Dramatic farmyard rooster with sculpted scalloped comb, swinging wattle, layered hackle neck feathers, articulated talking beak, and colorful tail plumes.',
    featured: true,
    planTier: 'free',
    accentColor: '#DC2626',
    stageBackdrop: 'linear-gradient(155deg, #2D120D 0%, #991B1B 52%, #EA580C 100%)',
    skinColor: '#F59E0B',
    outfitColor: '#FFF7ED',
    outfitAccent: '#047857',
    hairColor: '#DC2626',
    eyeColor: '#D97706',
    cheekColor: '#EF4444',
    searchKeywords: ['rooster', 'cock', 'murga', 'मुर्गा', 'chicken', 'bird', 'animal', 'जानवर', 'funny', 'sad'],
  },
  {
    id: 'rani-hen',
    name: 'Rani',
    emotion: 'love',
    defaultReaction: 'funny',
    archetype: 'hen',
    speciesGroup: 'animal',
    emotionLabel: 'Hen · मुर्गी',
    tagline: 'Textured brown 3D chicken GLB with talking beak, wing flap & tail wag',
    description:
      'Lightweight rigged brown chicken GLB (MIT, Microsoft) with WebP color/normal feather textures, animated talking beak, flapping wings, and wagging tail.',
    glbUrl: '/models/chicken-brown.glb',
    featured: true,
    planTier: 'free',
    accentColor: '#EA580C',
    stageBackdrop: 'linear-gradient(155deg, #2B180E 0%, #9A3412 54%, #F59E0B 100%)',
    skinColor: '#FDBA74',
    outfitColor: '#FDE68A',
    outfitAccent: '#B45309',
    hairColor: '#E11D48',
    eyeColor: '#7C2D12',
    cheekColor: '#FB7185',
    searchKeywords: ['hen', 'chicken', 'murgi', 'मुर्गी', 'bird', 'animal', 'जानवर', 'cute', 'funny', 'sad', 'glb', '3d'],
  },
  {
    id: 'chintu-goat',
    name: 'Chintu',
    emotion: 'funny',
    defaultReaction: 'funny',
    archetype: 'goat',
    speciesGroup: 'animal',
    emotionLabel: 'Goat · बकरी',
    tagline: 'Ridged horns, floppy ears, wiggling goatee beard & hilarious reactions',
    description:
      'Playful dappled 3D goat with sculpted curved horns, velvety drooping ears, bouncy chin beard synced to speech, expressive eyes, and cloven hooves.',
    featured: true,
    planTier: 'free',
    accentColor: '#A16207',
    stageBackdrop: 'linear-gradient(155deg, #1E2920 0%, #3F6212 52%, #65A30D 100%)',
    skinColor: '#F5EFE6',
    outfitColor: '#D6CFC2',
    outfitAccent: '#785A40',
    hairColor: '#574232',
    eyeColor: '#B45309',
    cheekColor: '#F4A29E',
    searchKeywords: ['goat', 'bakri', 'bakra', 'बकरी', 'बकरा', 'animal', 'जानवर', 'funny', 'sad'],
  },
  {
    id: 'mithu-parrot',
    name: 'Mithu',
    emotion: 'funny',
    defaultReaction: 'laughing',
    archetype: 'parrot',
    speciesGroup: 'animal',
    emotionLabel: 'Parrot · तोता',
    tagline: 'Emerald plumage, Indian ringneck collar, hooked crimson beak & talkative charm',
    description:
      'Vibrant talking parrot with glossy hooked red beak, rosy-black ringneck collar, rainbow wing tips, expressive eyes, and energetic wing flaps.',
    featured: true,
    planTier: 'free',
    accentColor: '#16A34A',
    stageBackdrop: 'linear-gradient(155deg, #052E16 0%, #15803D 54%, #22C55E 100%)',
    skinColor: '#22C55E',
    outfitColor: '#16A34A',
    outfitAccent: '#FACC15',
    hairColor: '#DC2626',
    eyeColor: '#EA580C',
    cheekColor: '#FB7185',
    searchKeywords: ['parrot', 'tota', 'mithu', 'तोता', 'मिट्ठू', 'bird', 'animal', 'जानवर', 'talk', 'funny'],
  },
  {
    id: 'chiku-mouse',
    name: 'Chiku',
    emotion: 'shocked',
    defaultReaction: 'funny',
    archetype: 'mouse',
    speciesGroup: 'animal',
    emotionLabel: 'Mouse · चूहा',
    tagline: 'Giant twitching pink ears, buck teeth, bouncy whiskers & squeaky charm',
    description:
      'Adorable silver-grey cartoon mouse with oversized round dish ears, twitching pink button nose, animated whiskers, visible front buck teeth, and curly tail.',
    featured: true,
    planTier: 'free',
    accentColor: '#EC4899',
    stageBackdrop: 'linear-gradient(155deg, #1E1B2E 0%, #4C1D95 52%, #7C3AED 100%)',
    skinColor: '#94A3B8',
    outfitColor: '#CBD5E1',
    outfitAccent: '#F9A8D4',
    hairColor: '#64748B',
    eyeColor: '#1E293B',
    cheekColor: '#F472B6',
    searchKeywords: ['mouse', 'rat', 'chuha', 'चूहा', 'rodent', 'animal', 'जानवर', 'cute', 'funny', 'sad'],
  },
  {
    id: 'kitty-cat',
    name: 'Kitty',
    emotion: 'love',
    defaultReaction: 'love',
    archetype: 'cat',
    speciesGroup: 'animal',
    emotionLabel: 'Cat · बिल्ली',
    tagline: 'Ginger tabby stripes, twitching pointed ears, gold collar bell & swishing tail',
    description:
      'Expressive orange tabby cat with soft striped fur, pink-lined swivel ears, delicate whiskers, glowing emerald eyes, golden jingle bell collar, and sassy expressions.',
    featured: true,
    planTier: 'free',
    accentColor: '#F97316',
    stageBackdrop: 'linear-gradient(155deg, #2D1824 0%, #9D174D 52%, #F97316 100%)',
    skinColor: '#FB923C',
    outfitColor: '#FFF7ED',
    outfitAccent: '#F59E0B',
    hairColor: '#C2410C',
    eyeColor: '#10B981',
    cheekColor: '#FB7185',
    searchKeywords: ['cat', 'kitty', 'billi', 'बिल्ली', 'meow', 'pet', 'animal', 'जानवर', 'cute', 'sad'],
  },
  {
    id: 'gauri-cow',
    name: 'Gauri',
    emotion: 'sad',
    defaultReaction: 'funny',
    archetype: 'cow',
    speciesGroup: 'animal',
    emotionLabel: 'Cow · गाय',
    tagline: 'Spotted cowhide, soft wide pink muzzle, brass temple bell & gentle eyes',
    description:
      'Lovable black-and-white spotted cow with sculpted cream horns, wide talking pink snout, floppy ears, shimmering brass neck bell, and heartfelt facial expressions.',
    featured: true,
    planTier: 'free',
    accentColor: '#0F766E',
    stageBackdrop: 'linear-gradient(155deg, #132A2E 0%, #115E59 52%, #0D9488 100%)',
    skinColor: '#F8FAFC',
    outfitColor: '#1E293B',
    outfitAccent: '#FBBF24',
    hairColor: '#1E293B',
    eyeColor: '#451A03',
    cheekColor: '#F9A8D4',
    searchKeywords: ['cow', 'gaay', 'gau', 'गाय', 'animal', 'जानवर', 'farm', 'funny', 'sad'],
  },
  {
    id: 'sheru-dog',
    name: 'Sheru',
    emotion: 'funny',
    defaultReaction: 'party',
    archetype: 'dog',
    speciesGroup: 'animal',
    emotionLabel: 'Dog · कुत्ता',
    tagline: 'Bouncy floppy ears, glossy nose, happy tongue & red bandana collar',
    description:
      'Loyal golden-caramel pup with swinging chocolate ears, shiny wet button nose, animated wagging tail, red bandana collar with gold tag, and big cartoon expressions.',
    featured: false,
    planTier: 'free',
    accentColor: '#D97706',
    stageBackdrop: 'linear-gradient(155deg, #271A10 0%, #92400E 52%, #D97706 100%)',
    skinColor: '#E5A65E',
    outfitColor: '#FFF3E0',
    outfitAccent: '#DC2626',
    hairColor: '#7C3E1D',
    eyeColor: '#451A03',
    cheekColor: '#F48C82',
    searchKeywords: ['dog', 'puppy', 'kutta', 'कुत्ता', 'sheru', 'pet', 'animal', 'जानवर', 'funny'],
  },
  {
    id: 'babloo-monkey',
    name: 'Babloo',
    emotion: 'funny',
    defaultReaction: 'laughing',
    archetype: 'monkey',
    speciesGroup: 'animal',
    emotionLabel: 'Monkey · बंदर',
    tagline: 'Mischievous grins, big round ears, curly tail & nonstop comic energy',
    description:
      'Cheeky jungle monkey with warm chestnut fur, sculpted tan face mask, lively round side ears, bouncy head waggles, and hilarious animated gestures.',
    featured: false,
    planTier: 'free',
    accentColor: '#B45309',
    stageBackdrop: 'linear-gradient(155deg, #211A0E 0%, #854D0E 52%, #CA8A04 100%)',
    skinColor: '#8B522B',
    outfitColor: '#F2C99E',
    outfitAccent: '#FACC15',
    hairColor: '#5C3317',
    eyeColor: '#3B1F0E',
    cheekColor: '#F48C7D',
    searchKeywords: ['monkey', 'bandar', 'बंदर', 'babloo', 'chimp', 'animal', 'जानवर', 'funny', 'comedy'],
  },
  {
    id: 'simba-lion',
    name: 'Simba',
    emotion: 'angry',
    defaultReaction: 'angry',
    archetype: 'lion',
    speciesGroup: 'animal',
    emotionLabel: 'Lion · शेर',
    tagline: 'Majestic fiery sculpted mane, bold feline jaw & dramatic jungle roars',
    description:
      'King of the jungle with multi-layered spiky golden-amber mane, sculpted whiskers, powerful roaring mouth synced to voice, and royal brow expressions.',
    featured: false,
    planTier: 'free',
    accentColor: '#B45309',
    stageBackdrop: 'linear-gradient(155deg, #26120A 0%, #9A3412 52%, #D97706 100%)',
    skinColor: '#EAB354',
    outfitColor: '#FEF3C7',
    outfitAccent: '#B45309',
    hairColor: '#9A3412',
    eyeColor: '#D97706',
    cheekColor: '#EA580C',
    searchKeywords: ['lion', 'sher', 'शेर', 'simba', 'king', 'jungle', 'animal', 'जानवर', 'angry'],
  },
  {
    id: 'gajju-elephant',
    name: 'Gajju',
    emotion: 'love',
    defaultReaction: 'party',
    archetype: 'elephant',
    speciesGroup: 'animal',
    emotionLabel: 'Elephant · हाथी',
    tagline: 'Flapping fan ears, animated curling trunk, ivory tusks & joyful bounce',
    description:
      'Gentle giant baby elephant with wide pink-lined flapping ears, articulated multi-joint curling trunk that dances with your voice, cute tusks, and soulful eyes.',
    featured: false,
    planTier: 'free',
    accentColor: '#0284C7',
    stageBackdrop: 'linear-gradient(155deg, #172536 0%, #1E40AF 52%, #0284C7 100%)',
    skinColor: '#8CA3B8',
    outfitColor: '#CBD5E1',
    outfitAccent: '#F9A8D4',
    hairColor: '#64748B',
    eyeColor: '#1E293B',
    cheekColor: '#F472B6',
    searchKeywords: ['elephant', 'hathi', 'हाथी', 'gajju', 'animal', 'जानवर', 'cute', 'funny'],
  },
  {
    id: 'tinku-frog',
    name: 'Tinku',
    emotion: 'shocked',
    defaultReaction: 'funny',
    archetype: 'frog',
    speciesGroup: 'animal',
    emotionLabel: 'Frog · मेंढक',
    tagline: 'Giant perched dome eyes, wide elastic grin & puffing talking throat sac',
    description:
      'Glossy emerald cartoon frog with bulging top-mounted eyes, wide stretchy talking mouth, inflating vocal throat sac synced to speech energy, and webbed hands.',
    featured: false,
    planTier: 'free',
    accentColor: '#22C55E',
    stageBackdrop: 'linear-gradient(155deg, #072A1E 0%, #047857 52%, #10B981 100%)',
    skinColor: '#4ADE80',
    outfitColor: '#D9F99D',
    outfitAccent: '#15803D',
    hairColor: '#166534',
    eyeColor: '#EAB308',
    cheekColor: '#FB7185',
    searchKeywords: ['frog', 'mendhak', 'मेंढक', 'toad', 'tinku', 'animal', 'जानवर', 'funny', 'shocked'],
  },

  // ===================== 6 OFFICIAL STYLE GUIDE HERO CHARACTERS =====================
  {
    id: 'studio-host-creator',
    name: 'Arjun',
    emotion: 'funny',
    defaultReaction: 'funny',
    archetype: 'studio-host',
    speciesGroup: 'human',
    emotionLabel: 'Host / Creator · होस्ट',
    tagline: 'Signature TALK3D hoodie, sculpted wavy hair, soulful eyes & welcoming creator pose',
    description:
      'Official TALK3D Style Guide host avatar with warm subsurface-tinted skin, sculpted dark wavy hair strands, TALK3D logo hoodie, and expressive Pixar-style face rig.',
    featured: true,
    planTier: 'free',
    accentColor: '#8B5CF6',
    stageBackdrop: 'linear-gradient(155deg, #0D102B 0%, #3B1F7A 48%, #0EA5E9 100%)',
    skinColor: '#DC9972',
    outfitColor: '#151428',
    outfitAccent: '#8B5CF6',
    hairColor: '#181110',
    eyeColor: '#4F2812',
    cheekColor: '#D45450',
    searchKeywords: ['host', 'creator', 'arjun', 'talk3d', 'hoodie', 'style star', 'youtuber', 'presenter', 'human'],
  },
  {
    id: 'studio-indian-female',
    name: 'Meera',
    emotion: 'love',
    defaultReaction: 'love',
    archetype: 'studio-indian',
    speciesGroup: 'human',
    emotionLabel: 'Indian Female · मीरा',
    tagline: 'Red & gold saree drape, glowing jhumka earrings, bindi & graceful expressive lashes',
    description:
      'Official TALK3D Style Guide Indian female avatar with silky sculpted hair, gold jhumkas, red bindi, ornate saree border, and warm cinematic lip-sync expressions.',
    featured: true,
    planTier: 'free',
    accentColor: '#EC4899',
    stageBackdrop: 'linear-gradient(155deg, #2D0F22 0%, #9F1239 50%, #F59E0B 100%)',
    skinColor: '#D69570',
    outfitColor: '#B91C1C',
    outfitAccent: '#F59E0B',
    hairColor: '#1F1617',
    eyeColor: '#5C2E16',
    cheekColor: '#D4545D',
    searchKeywords: ['indian', 'female', 'meera', 'saree', 'jhumka', 'bindi', 'style star', 'girl', 'woman', 'human'],
  },
  {
    id: 'studio-mythology-hero',
    name: 'Raghav',
    emotion: 'shocked',
    defaultReaction: 'party',
    archetype: 'studio-mythology',
    speciesGroup: 'human',
    emotionLabel: 'Mythology · पौराणिक',
    tagline: 'Top-knot sculpted hair, sacred tilak, rudraksha mala, arrow quiver & saffron dhoti',
    description:
      'Official TALK3D Style Guide mythology avatar crafted for devotional storytelling with sacred tilak, layered rudraksha beads, shoulder quiver, and noble posture.',
    featured: true,
    planTier: 'free',
    accentColor: '#F59E0B',
    stageBackdrop: 'linear-gradient(155deg, #1E1638 0%, #9A3412 52%, #F59E0B 100%)',
    skinColor: '#BA7B54',
    outfitColor: '#EA580C',
    outfitAccent: '#B45309',
    hairColor: '#1B1414',
    eyeColor: '#5E3218',
    cheekColor: '#A44A3A',
    searchKeywords: ['mythology', 'raghav', 'tilak', 'rudraksha', 'dhoti', 'bhakti', 'story', 'style star', 'human'],
  },
  {
    id: 'studio-teacher-explainer',
    name: 'Prof. Sharma',
    emotion: 'shocked',
    defaultReaction: 'funny',
    archetype: 'studio-teacher',
    speciesGroup: 'human',
    emotionLabel: 'Teacher / Explainer · गुरुजी',
    tagline: 'Fluffy silver hair, thick mustache, round spectacles & crisp white explainer lab coat',
    description:
      'Official TALK3D Style Guide educator avatar designed for facts, science, and tutorial videos with iconic round glasses, expressive raised brows, and pointing hand pose.',
    featured: true,
    planTier: 'free',
    accentColor: '#38BDF8',
    stageBackdrop: 'linear-gradient(155deg, #0F172A 0%, #4338CA 50%, #38BDF8 100%)',
    skinColor: '#DFA382',
    outfitColor: '#E8EDF4',
    outfitAccent: '#38BDF8',
    hairColor: '#DCE3EC',
    eyeColor: '#543522',
    cheekColor: '#CF6862',
    searchKeywords: ['teacher', 'explainer', 'professor', 'doctor', 'science', 'facts', 'sharma', 'style star', 'human'],
  },
  {
    id: 'studio-cop-officer',
    name: 'Inspector Dev',
    emotion: 'angry',
    defaultReaction: 'angry',
    archetype: 'studio-cop',
    speciesGroup: 'human',
    emotionLabel: 'Cop / Officer · इंस्पेक्टर',
    tagline: 'Peaked khaki cap with badge, bold handlebar mustache, shoulder stars & nameplate',
    description:
      'Official TALK3D Style Guide police officer avatar featuring tailored khaki uniform, crest badge, brass buttons, bold mustache, and commanding animated stance.',
    featured: true,
    planTier: 'free',
    accentColor: '#CA8A04',
    stageBackdrop: 'linear-gradient(155deg, #1E1B16 0%, #78350F 50%, #CA8A04 100%)',
    skinColor: '#C48660',
    outfitColor: '#947C50',
    outfitAccent: '#CA8A04',
    hairColor: '#1D1616',
    eyeColor: '#4F2C17',
    cheekColor: '#AD5848',
    searchKeywords: ['cop', 'police', 'officer', 'inspector', 'dev', 'khaki', 'uniform', 'style star', 'human'],
  },
  {
    id: 'studio-comedy-kid',
    name: 'Bunty',
    emotion: 'funny',
    defaultReaction: 'laughing',
    archetype: 'studio-comedy',
    speciesGroup: 'human',
    emotionLabel: 'Funny / Comedy · कॉमेडी',
    tagline: 'Red & royal blue cap, wide cheerful eyes, yellow-blue hoodie & thumbs-up energy',
    description:
      'Official TALK3D Style Guide comedy avatar built for viral Reels, jokes, and kids storytelling with bouncy oversized eyes, playful cap, and bright dual-tone hoodie.',
    featured: true,
    planTier: 'free',
    accentColor: '#2563EB',
    stageBackdrop: 'linear-gradient(155deg, #0D1B3E 0%, #1D4ED8 50%, #EAB308 100%)',
    skinColor: '#E0A07C',
    outfitColor: '#EAB308',
    outfitAccent: '#2563EB',
    hairColor: '#261A17',
    eyeColor: '#663418',
    cheekColor: '#DB6058',
    searchKeywords: ['comedy', 'funny', 'bunty', 'kid', 'cap', 'hoodie', 'jokes', 'reels', 'style star', 'human'],
  },

  // ===================== 14 DETAILED 3D HUMAN CHARACTERS =====================
  {
    id: 'aarav-boy',
    name: 'Aarav',
    emotion: 'funny',
    defaultReaction: 'funny',
    archetype: 'aarav',
    speciesGroup: 'human',
    emotionLabel: 'Friendly Boy · आरव',
    tagline: 'Voluminous dark brown hair, big expressive brown eyes & blue denim jacket over white hoodie',
    description:
      'Cheerful young Indian 3D cartoon boy with sculpted dark brown hair, warm brown eyes, friendly smile, white hoodie collar and hood, and blue denim jacket.',
    featured: true,
    planTier: 'free',
    accentColor: '#2563EB',
    stageBackdrop: 'linear-gradient(155deg, #0B1226 0%, #1D4ED8 55%, #0EA5E9 100%)',
    skinColor: '#F3C5A3',
    outfitColor: '#1E56C5',
    outfitAccent: '#F8FAFC',
    hairColor: '#2A1810',
    eyeColor: '#4B2816',
    cheekColor: '#F28B7E',
    glbUrl: '/models/aarav.glb',
    searchKeywords: [
      'aarav',
      'आरव',
      'friendly boy',
      'boy',
      'teen',
      'denim jacket',
      'hoodie',
      'cartoon',
      'indian',
      'human',
    ],
  },
  {
    id: 'siya-girl',
    name: 'Siya',
    emotion: 'love',
    defaultReaction: 'love',
    archetype: 'siya',
    speciesGroup: 'human',
    emotionLabel: 'Expressive Girl · सिया',
    tagline: 'Long dark hair, gold jhumka earrings, delicate bindi & pink embroidered Indian outfit',
    description:
      'Expressive young Indian 3D cartoon girl with flowing dark hair, large warm brown eyes, red bindi, gold jhumkas and necklace, and pink embroidered traditional attire.',
    featured: true,
    planTier: 'free',
    accentColor: '#EC4899',
    stageBackdrop: 'linear-gradient(155deg, #2B1024 0%, #9D174D 54%, #EC4899 100%)',
    skinColor: '#F4C7A8',
    outfitColor: '#EC4899',
    outfitAccent: '#F6C453',
    hairColor: '#1B1418',
    eyeColor: '#4B2816',
    cheekColor: '#FB7185',
    glbUrl: '/models/siya.glb',
    searchKeywords: [
      'siya',
      'सिया',
      'expressive girl',
      'girl',
      'pink kurti',
      'jhumka',
      'traditional',
      'cartoon',
      'indian',
      'human',
    ],
  },
  {
    id: 'kavya-saree',
    name: 'Kavya',
    emotion: 'love',
    archetype: 'siya',
    speciesGroup: 'human',
    emotionLabel: 'Indian Saree · काव्या',
    tagline: 'Royal red silk saree with gold zari border, bindi, kajal eyes & full lip-sync rig',
    description:
      'Graceful Indian 3D character wearing a woven crimson silk saree with antique gold zari border and jewelry, upgraded with real UV PBR textures, 22-bone humanoid skeleton, 22 lip-sync & expression morph targets, and embedded Idle/Talk animations.',
    featured: true,
    planTier: 'free',
    accentColor: '#DC2626',
    stageBackdrop: 'linear-gradient(155deg, #2D0914 0%, #991B1B 52%, #DC2626 100%)',
    skinColor: '#F6C2A4',
    outfitColor: '#A60C23',
    outfitAccent: '#DAA441',
    hairColor: '#3A2019',
    eyeColor: '#4A2B18',
    cheekColor: '#E8706C',
    glbUrl: '/models/indian-saree-woman.glb',
    searchKeywords: [
      'kavya',
      'काव्या',
      'saree',
      'साड़ी',
      'indian woman',
      'red saree',
      'gold zari',
      'traditional',
      'bindi',
      'indian',
      'human',
    ],
  },
  {
    id: 'bablu-comedy',
    name: 'Bablu',
    emotion: 'funny',
    defaultReaction: 'laughing',
    archetype: 'bablu',
    speciesGroup: 'human',
    emotionLabel: 'Comedy King · बबलू',
    tagline: 'Curly hair with striped headband, thick curved moustache & floral shirt over yellow tee',
    description:
      'Comical Indian 3D cartoon entertainer with voluminous curly dark hair, red-white-blue headband, thick upturned black moustache, wide expressive eyes, and bright floral overshirt.',
    featured: true,
    planTier: 'free',
    accentColor: '#F59E0B',
    stageBackdrop: 'linear-gradient(155deg, #29180B 0%, #B45309 54%, #F59E0B 100%)',
    skinColor: '#EEB993',
    outfitColor: '#FACC15',
    outfitAccent: '#EF4444',
    hairColor: '#191414',
    eyeColor: '#3B2316',
    cheekColor: '#F28679',
    glbUrl: '/models/bablu.glb',
    searchKeywords: [
      'bablu',
      'बबलू',
      'comedy king',
      'funny',
      'comedy',
      'moustache',
      'floral shirt',
      'headband',
      'indian',
      'human',
    ],
  },
  {
    id: 'dadaji-mentor',
    name: 'Dadaji',
    emotion: 'love',
    defaultReaction: 'funny',
    archetype: 'dadaji',
    speciesGroup: 'human',
    emotionLabel: 'Wise Mentor · दादाजी',
    tagline: 'White hair & full beard, round spectacles, cream kurta & patterned red traditional shawl',
    description:
      'Warm elderly Indian 3D cartoon mentor with swept silver-white hair, white handlebar moustache and full beard, round wireframe glasses, cream kurta, and red-cream patterned shawl.',
    featured: true,
    planTier: 'free',
    accentColor: '#B45309',
    stageBackdrop: 'linear-gradient(155deg, #241910 0%, #78350F 54%, #D97706 100%)',
    skinColor: '#E5B492',
    outfitColor: '#F5EAD7',
    outfitAccent: '#A62B2B',
    hairColor: '#EDF1F5',
    eyeColor: '#3D271C',
    cheekColor: '#E58A7E',
    glbUrl: '/models/dadaji.glb',
    searchKeywords: [
      'dadaji',
      'दादाजी',
      'wise mentor',
      'grandpa',
      'elder',
      'white beard',
      'spectacles',
      'shawl',
      'kurta',
      'human',
    ],
  },
  {
    id: 'rudra-attitude',
    name: 'Rudra',
    emotion: 'angry',
    defaultReaction: 'angry',
    archetype: 'rudra',
    speciesGroup: 'human',
    emotionLabel: 'Attitude Boy · रुद्र',
    tagline: 'Thick dark styled hair, trimmed beard, black leather jacket & silver Om pendant',
    description:
      'Confident young Indian 3D cartoon character with swept dark hair, sharp brows, light trimmed beard and moustache, black leather biker jacket, black tee, and silver Om pendant.',
    featured: true,
    planTier: 'free',
    accentColor: '#DC2626',
    stageBackdrop: 'linear-gradient(155deg, #09090B 0%, #3F0D12 54%, #991B1B 100%)',
    skinColor: '#E8B696',
    outfitColor: '#181A1F',
    outfitAccent: '#CBD5E1',
    hairColor: '#161414',
    eyeColor: '#2B1B12',
    cheekColor: '#D6897C',
    glbUrl: '/models/rudra.glb',
    searchKeywords: [
      'rudra',
      'रुद्र',
      'attitude boy',
      'leather jacket',
      'om pendant',
      'beard',
      'cool',
      'indian',
      'human',
    ],
  },
  {
    id: 'ananya-girl',
    name: 'Ananya',
    emotion: 'love',
    defaultReaction: 'love',
    archetype: 'girl',
    speciesGroup: 'human',
    emotionLabel: 'Girl · लड़की',
    tagline: 'Long flowing hair, jhumka earrings, fluttering lashes & expressive charm',
    description:
      'Detailed young female 3D character with sculpted wavy hair, maroon bindi, dangling golden jhumkas, draped dupatta, bangles, and lively talking expressions.',
    featured: true,
    planTier: 'free',
    accentColor: '#E11D48',
    stageBackdrop: 'linear-gradient(155deg, #2D1229 0%, #881337 52%, #E11D48 100%)',
    skinColor: '#F3C7A9',
    outfitColor: '#0F766E',
    outfitAccent: '#F59E0B',
    hairColor: '#1B1418',
    eyeColor: '#4A2C2A',
    cheekColor: '#FB7185',
    searchKeywords: ['girl', 'woman', 'lady', 'ladki', 'लड़की', 'लड़की', 'ananya', 'cute', 'indian', 'human'],
  },
  {
    id: 'dadi-grandma',
    name: 'Dadi Maa',
    emotion: 'funny',
    defaultReaction: 'funny',
    archetype: 'grandma',
    speciesGroup: 'human',
    emotionLabel: 'Grandma · बूढी',
    tagline: 'Silver hair bun with gajra, gold spectacles, saree pallu & warm stories',
    description:
      'Expressive elderly grandmother with realistic laugh lines, neatly tied silver bun with jasmine flowers, gold reading glasses, pearl studs, bangles, and loving nods.',
    featured: true,
    planTier: 'free',
    accentColor: '#D97706',
    stageBackdrop: 'linear-gradient(155deg, #2B1810 0%, #78350F 55%, #B45309 100%)',
    skinColor: '#E6B99B',
    outfitColor: '#B91C1C',
    outfitAccent: '#FBBF24',
    hairColor: '#D6D9E0',
    eyeColor: '#4E342E',
    cheekColor: '#E88D82',
    searchKeywords: ['grandma', 'grandmother', 'old woman', 'dadi', 'nani', 'budhi', 'बूढी', 'बूढ़ी', 'दादी', 'elderly', 'human'],
  },
  {
    id: 'dada-grandpa',
    name: 'Dada Ji',
    emotion: 'angry',
    defaultReaction: 'angry',
    archetype: 'grandpa',
    speciesGroup: 'human',
    emotionLabel: 'Grandpa · बूढा',
    tagline: 'Curled silver moustache, Nehru vest, spectacles & witty elder expressions',
    description:
      'Dignified elderly grandfather with animated white handlebar moustache, trimmed chin beard, tortoiseshell glasses, brass-button waistcoat, wristwatch, and expressive hand gestures.',
    featured: true,
    planTier: 'free',
    accentColor: '#7C2D12',
    stageBackdrop: 'linear-gradient(155deg, #1C1917 0%, #44403C 52%, #78716C 100%)',
    skinColor: '#DFB091',
    outfitColor: '#6D2E2E',
    outfitAccent: '#F5E6C8',
    hairColor: '#DCE0E6',
    eyeColor: '#3E2723',
    cheekColor: '#D98A7C',
    searchKeywords: ['grandpa', 'grandfather', 'old man', 'dada', 'nana', 'budha', 'बूढा', 'बूढ़ा', 'दादा', 'elderly', 'human'],
  },
  {
    id: 'milo-sad',
    name: 'Milo',
    emotion: 'sad',
    defaultReaction: 'sad',
    archetype: 'sad',
    speciesGroup: 'human',
    emotionLabel: 'Sad',
    tagline: 'Watery eyes, falling 3D tears, layered hoodie & heartfelt sighs',
    description:
      'Expressive slumped posture, shimmering tear drops, quivering lip sync, layered bangs, and soulful downcast eyes.',
    featured: false,
    planTier: 'free',
    accentColor: '#3B82F6',
    stageBackdrop: 'linear-gradient(155deg, #1E293B 0%, #273B66 55%, #172554 100%)',
    skinColor: '#F3C8B2',
    outfitColor: '#4F6EDB',
    outfitAccent: '#CBD5FF',
    hairColor: '#252A44',
    eyeColor: '#2563EB',
    cheekColor: '#E5989B',
    searchKeywords: ['sad', 'cry', 'crying', 'tears', 'emotional', 'boy', 'milo', 'उदास', 'रोना', 'human'],
  },
  {
    id: 'bongo-funny',
    name: 'Bongo',
    emotion: 'funny',
    defaultReaction: 'funny',
    archetype: 'funny',
    speciesGroup: 'human',
    emotionLabel: 'Funny',
    tagline: 'Bouncy comic energy, wild grins, goofy glasses & playful gloves',
    description:
      'Oversized round glasses, bouncy head waggles, exaggerated comedic mouth stretch, curly hair puffs, and stitched white cartoon gloves.',
    featured: false,
    planTier: 'free',
    accentColor: '#F97316',
    stageBackdrop: 'linear-gradient(155deg, #292524 0%, #7C2D12 52%, #EA580C 100%)',
    skinColor: '#F6C6A5',
    outfitColor: '#F97316',
    outfitAccent: '#14B8A6',
    hairColor: '#431407',
    eyeColor: '#0F766E',
    cheekColor: '#FB923C',
    searchKeywords: ['funny', 'comedy', 'laugh', 'joker', 'comic', 'bongo', 'मजेदार', 'हंसी', 'human'],
  },
  {
    id: 'rocco-angry',
    name: 'Rocco',
    emotion: 'angry',
    defaultReaction: 'angry',
    archetype: 'angry',
    speciesGroup: 'human',
    emotionLabel: 'Angry',
    tagline: 'Furrowed brows, steam puffs, varsity jacket & fiery fist jabs',
    description:
      'Sharp scowling brows, steam rising on loud syllables, forehead anger vein, aggressive lean-in, and heated blush intensity.',
    featured: false,
    planTier: 'free',
    accentColor: '#DC2626',
    stageBackdrop: 'linear-gradient(155deg, #1F1215 0%, #7F1D1D 58%, #991B1B 100%)',
    skinColor: '#EDB99A',
    outfitColor: '#B91C1C',
    outfitAccent: '#F59E0B',
    hairColor: '#18181B',
    eyeColor: '#D97706',
    cheekColor: '#EF4444',
    searchKeywords: ['angry', 'mad', 'rage', 'gussa', 'rocco', 'गुस्सा', 'human'],
  },
  {
    id: 'lumi-love',
    name: 'Lumi',
    emotion: 'love',
    defaultReaction: 'love',
    archetype: 'love',
    speciesGroup: 'human',
    emotionLabel: 'Love',
    tagline: 'Rosy blush, floating 3D hearts, ribbon bow & bashful smiles',
    description:
      'Sparkling twin-catchlight eyes, glowing cheek blush, floating sculpted hearts, pearl cardigan, and sweet shy head tilts.',
    featured: false,
    planTier: 'free',
    accentColor: '#EC4899',
    stageBackdrop: 'linear-gradient(155deg, #2B1226 0%, #831843 55%, #BE185D 100%)',
    skinColor: '#F8D4C2',
    outfitColor: '#F472B6',
    outfitAccent: '#FFF1F2',
    hairColor: '#3B1E2E',
    eyeColor: '#9D174D',
    cheekColor: '#FB7185',
    searchKeywords: ['love', 'romantic', 'cute', 'shy', 'pyar', 'lumi', 'प्यार', 'human'],
  },
  {
    id: 'zappy-shocked',
    name: 'Zappy',
    emotion: 'shocked',
    defaultReaction: 'shocked',
    archetype: 'shocked',
    speciesGroup: 'human',
    emotionLabel: 'Shocked',
    tagline: 'Jaw-dropping gasps, wild spikes, and crackling electric jolts',
    description:
      'Wide startled eyes, audio-triggered recoil jolts, raised surprised hands, and popping 3D spark accents.',
    featured: false,
    planTier: 'free',
    accentColor: '#EAB308',
    stageBackdrop: 'linear-gradient(155deg, #171E2E 0%, #1E3A8A 55%, #0284C7 100%)',
    skinColor: '#F2C5A8',
    outfitColor: '#FACC15',
    outfitAccent: '#1D4ED8',
    hairColor: '#1E1B4B',
    eyeColor: '#0284C7',
    cheekColor: '#FDBA74',
    searchKeywords: ['shocked', 'surprised', 'wow', 'omg', 'zappy', 'हैरान', 'human'],
  },
  {
    id: 'victor-doom',
    name: 'Victor',
    emotion: 'angry',
    defaultReaction: 'angry',
    archetype: 'doom',
    speciesGroup: 'human',
    emotionLabel: 'Iron Doom · लॉर्ड विक्टर',
    tagline: 'Forest-green cloak hood, riveted steel mask, twin medallions & talking mouth grille',
    description:
      'Armored hooded sorcerer wearing a brushed-steel riveted faceplate mask, recessed intense human eyes, forest-green woven hood & cape, chainmail gorget, engraved chest armor, and starburst silver medallions linked by chain.',
    featured: true,
    planTier: 'free',
    accentColor: '#15803D',
    stageBackdrop: 'linear-gradient(155deg, #140806 0%, #991B1B 52%, #EA580C 100%)',
    skinColor: '#C98A72',
    outfitColor: '#2F5B43',
    outfitAccent: '#94A3B8',
    hairColor: '#1E293B',
    eyeColor: '#3B1F14',
    cheekColor: '#B91C1C',
    searchKeywords: [
      'doom',
      'dr doom',
      'doctor doom',
      'victor',
      'लॉर्ड विक्टर',
      'मास्क',
      'mask',
      'iron',
      'armor',
      'green hood',
      'cloak',
      'villain',
      'superhero',
      'human',
    ],
  },
];

export const BACKGROUND_PRESETS: BackgroundPreset[] = [
  {
    id: 'cartoon-studio',
    name: 'Cartoon Studio',
    type: 'studio',
    planTier: 'free',
    primaryColor: '#1E293B',
    secondaryColor: '#334155',
    accentColor: '#38BDF8',
    previewCss: 'radial-gradient(circle at 50% 35%, #334155 0%, #0F172A 100%)',
  },
  {
    id: 'solid-slate',
    name: 'Clean Slate',
    type: 'solid',
    planTier: 'free',
    primaryColor: '#18181B',
    secondaryColor: '#18181B',
    previewCss: '#18181B',
  },
  {
    id: 'solid-cream',
    name: 'Warm Studio',
    type: 'solid',
    planTier: 'free',
    primaryColor: '#EFECE6',
    secondaryColor: '#EFECE6',
    previewCss: '#EFECE6',
  },
  {
    id: 'gradient-sunset',
    name: 'Coral Sunset',
    type: 'gradient',
    planTier: 'free',
    primaryColor: '#FB7185',
    secondaryColor: '#F59E0B',
    previewCss: 'linear-gradient(160deg, #FB7185 0%, #F59E0B 100%)',
  },
  {
    id: 'gradient-ocean',
    name: 'Deep Cobalt',
    type: 'gradient',
    planTier: 'free',
    primaryColor: '#2563EB',
    secondaryColor: '#0F172A',
    previewCss: 'linear-gradient(160deg, #2563EB 0%, #0F172A 100%)',
  },
  {
    id: 'funny-pop',
    name: 'Funny Stage',
    type: 'funny',
    planTier: 'free',
    primaryColor: '#FDE047',
    secondaryColor: '#FB923C',
    accentColor: '#EF4444',
    previewCss: 'repeating-conic-gradient(from 0deg, #FDE047 0deg 18deg, #FBBF24 18deg 36deg)',
  },
  {
    id: 'romantic-dream',
    name: 'Romantic Glow',
    type: 'romantic',
    planTier: 'free',
    primaryColor: '#831843',
    secondaryColor: '#F472B6',
    accentColor: '#FBCFE8',
    previewCss: 'linear-gradient(160deg, #831843 0%, #DB2777 55%, #F9A8D4 100%)',
  },
  {
    id: 'sad-rain',
    name: 'Sad Rainy Night',
    type: 'sad',
    planTier: 'free',
    primaryColor: '#0F172A',
    secondaryColor: '#1E3A5F',
    accentColor: '#93C5FD',
    previewCss: 'linear-gradient(180deg, #0F172A 0%, #1E3A5F 100%)',
  },
  {
    id: 'neon-stage',
    name: 'Neon Cyber Stage',
    type: 'neon-stage',
    planTier: 'free',
    primaryColor: '#0B061E',
    secondaryColor: '#3B0764',
    accentColor: '#22D3EE',
    previewCss:
      'radial-gradient(circle at 50% 30%, #7E22CE 0%, #1E1B4B 52%, #090514 100%)',
  },
  {
    id: 'podcast-lounge',
    name: 'Podcast Luxury',
    type: 'podcast-lounge',
    planTier: 'free',
    primaryColor: '#29170B',
    secondaryColor: '#451A03',
    accentColor: '#F59E0B',
    previewCss:
      'radial-gradient(circle at 50% 35%, #78350F 0%, #29170B 65%, #120904 100%)',
  },
  {
    id: 'newsroom-live',
    name: 'TV Newsroom',
    type: 'newsroom-live',
    planTier: 'free',
    primaryColor: '#0A192F',
    secondaryColor: '#1D4ED8',
    accentColor: '#EF4444',
    previewCss:
      'linear-gradient(160deg, #0A192F 0%, #1E3A8A 58%, #0F172A 100%)',
  },
  {
    id: 'diwali-lights',
    name: 'Festive Lights',
    type: 'diwali-lights',
    planTier: 'free',
    primaryColor: '#2E1065',
    secondaryColor: '#701A75',
    accentColor: '#FBBF24',
    previewCss:
      'radial-gradient(circle at 50% 25%, #9D174D 0%, #3B0764 55%, #170B2B 100%)',
  },
  {
    id: 'golden-beach',
    name: 'Sunset Beach',
    type: 'golden-beach',
    planTier: 'free',
    primaryColor: '#FB7185',
    secondaryColor: '#FDBA74',
    accentColor: '#0EA5E9',
    previewCss:
      'linear-gradient(180deg, #FB7185 0%, #FDBA74 52%, #0284C7 74%, #E7C697 100%)',
  },
  {
    id: 'sakura-garden',
    name: 'Sakura Blossom',
    type: 'sakura-garden',
    planTier: 'free',
    primaryColor: '#FCE7F3',
    secondaryColor: '#FBCFE8',
    accentColor: '#EC4899',
    previewCss:
      'linear-gradient(170deg, #BAE6FD 0%, #FCE7F3 45%, #FBCFE8 100%)',
  },
  {
    id: 'royal-palace',
    name: 'Royal Palace',
    type: 'royal-palace',
    planTier: 'free',
    primaryColor: '#064E3B',
    secondaryColor: '#022C22',
    accentColor: '#FBBF24',
    previewCss:
      'radial-gradient(circle at 50% 35%, #047857 0%, #064E3B 50%, #022C22 100%)',
  },
  {
    id: 'aurora-night',
    name: 'Aurora Borealis',
    type: 'aurora-night',
    planTier: 'free',
    primaryColor: '#040B1C',
    secondaryColor: '#0D9488',
    accentColor: '#A855F7',
    previewCss:
      'linear-gradient(165deg, #040B1C 0%, #0F766E 45%, #6D28D9 78%, #020617 100%)',
  },
  {
    id: 'street-urban',
    name: 'Urban Spotlight',
    type: 'street-urban',
    planTier: 'free',
    primaryColor: '#18181B',
    secondaryColor: '#27272A',
    accentColor: '#FF4D3D',
    previewCss:
      'linear-gradient(115deg, #3F1D2B 0%, #18181B 48%, #1E293B 100%)',
  },
  {
    id: 'pastel-creator',
    name: 'Pastel Creator',
    type: 'pastel-creator',
    planTier: 'free',
    primaryColor: '#E0E7FF',
    secondaryColor: '#FCE7F3',
    accentColor: '#99F6E4',
    previewCss:
      'radial-gradient(circle at 25% 25%, #CCFBF1 0%, #E0E7FF 48%, #FCE7F3 100%)',
  },
  {
    id: 'village-chabutra',
    name: 'गाँव का चबूतरा · Village Chabutra',
    type: 'village-chabutra',
    planTier: 'premium',
    primaryColor: '#F59E0B',
    secondaryColor: '#65A30D',
    accentColor: '#9A3412',
    previewCss: 'linear-gradient(180deg, #7DD3FC 0%, #FDE68A 46%, #4D7C0F 68%, #9A3412 100%)',
  },
  {
    id: 'village-farm',
    name: 'हरा खेत · Green Farm Field',
    type: 'village-farm',
    planTier: 'premium',
    primaryColor: '#38BDF8',
    secondaryColor: '#15803D',
    accentColor: '#78350F',
    previewCss: 'linear-gradient(180deg, #38BDF8 0%, #BAE6FD 48%, #22C55E 64%, #78350F 100%)',
  },
  {
    id: 'home-interior',
    name: 'घर का कमरा · Home Interior',
    type: 'home-interior',
    planTier: 'premium',
    primaryColor: '#FEF3C7',
    secondaryColor: '#92400E',
    accentColor: '#D97706',
    previewCss: 'linear-gradient(180deg, #FEF3C7 0%, #FDE68A 58%, #92400E 84%, #451A03 100%)',
  },
  {
    id: 'village-charpai',
    name: 'आँगन चारपाई · Courtyard Charpai',
    type: 'village-charpai',
    planTier: 'premium',
    primaryColor: '#FDBA74',
    secondaryColor: '#A16207',
    accentColor: '#78350F',
    previewCss: 'linear-gradient(180deg, #7DD3FC 0%, #FDE68A 45%, #B45309 70%, #78350F 100%)',
  },
  {
    id: 'bedroom-palang',
    name: 'बिस्तर / पलंग · Wooden Palang',
    type: 'bedroom-palang',
    planTier: 'premium',
    primaryColor: '#E0E7FF',
    secondaryColor: '#7C2D12',
    accentColor: '#EC4899',
    previewCss: 'linear-gradient(180deg, #E2E8F0 0%, #CBD5E1 52%, #7C2D12 76%, #451A03 100%)',
  },
  {
    id: 'tea-stall',
    name: 'चाय की टपरी · Chai Tapri',
    type: 'tea-stall',
    planTier: 'premium',
    primaryColor: '#F59E0B',
    secondaryColor: '#78350F',
    accentColor: '#16A34A',
    previewCss: 'linear-gradient(180deg, #FDBA74 0%, #B45309 55%, #451A03 100%)',
  },
  {
    id: 'school-classroom',
    name: 'क्लासरूम · School Classroom',
    type: 'school-classroom',
    planTier: 'premium',
    primaryColor: '#14532D',
    secondaryColor: '#FDE68A',
    accentColor: '#B45309',
    previewCss: 'linear-gradient(180deg, #FEF9C3 0%, #14532D 35%, #166534 65%, #92400E 100%)',
  },
  {
    id: 'temple-courtyard',
    name: 'मंदिर प्रांगण · Temple Angan',
    type: 'temple-courtyard',
    planTier: 'premium',
    primaryColor: '#EA580C',
    secondaryColor: '#FBBF24',
    accentColor: '#7C2D12',
    previewCss: 'linear-gradient(180deg, #FB923C 0%, #FDE047 50%, #9A3412 85%, #431407 100%)',
  },
  {
    id: 'jungle-river',
    name: 'नदी किनारा · Jungle Riverbank',
    type: 'jungle-river',
    planTier: 'premium',
    primaryColor: '#0284C7',
    secondaryColor: '#15803D',
    accentColor: '#166534',
    previewCss: 'linear-gradient(180deg, #38BDF8 0%, #166534 45%, #0284C7 75%, #78350F 100%)',
  },
  {
    id: 'market-street',
    name: 'बाज़ार गली · Desi Market',
    type: 'market-street',
    planTier: 'premium',
    primaryColor: '#DC2626',
    secondaryColor: '#F59E0B',
    accentColor: '#2563EB',
    previewCss: 'linear-gradient(180deg, #38BDF8 0%, #FDE047 45%, #B91C1C 72%, #3F3F46 100%)',
  },
  {
    id: 'coffee-shop',
    name: 'कॉफ़ी शॉप · Coffee Shop',
    type: 'coffee-shop',
    planTier: 'free',
    primaryColor: '#78350F',
    secondaryColor: '#F59E0B',
    accentColor: '#FEF3C7',
    previewCss: 'linear-gradient(180deg, #451A03 0%, #92400E 48%, #D97706 78%, #29170B 100%)',
  },
  {
    id: 'podcast-studio',
    name: 'पॉडकास्ट स्टूडियो · Podcast Studio',
    type: 'podcast-studio',
    planTier: 'free',
    primaryColor: '#1E1B4B',
    secondaryColor: '#EC4899',
    accentColor: '#06B6D4',
    previewCss: 'linear-gradient(135deg, #0F172A 0%, #312E81 48%, #EC4899 100%)',
  },
  {
    id: 'restaurant-dinner',
    name: 'रेस्टोरेंट · Candlelight Dinner',
    type: 'restaurant-dinner',
    planTier: 'free',
    primaryColor: '#450A0A',
    secondaryColor: '#991B1B',
    accentColor: '#FACC15',
    previewCss: 'linear-gradient(180deg, #1C1917 0%, #7F1D1D 52%, #B45309 88%, #1C1917 100%)',
  },
  {
    id: 'modern-office',
    name: 'मॉडर्न ऑफिस · Modern Office',
    type: 'modern-office',
    planTier: 'free',
    primaryColor: '#0284C7',
    secondaryColor: '#E2E8F0',
    accentColor: '#334155',
    previewCss: 'linear-gradient(180deg, #38BDF8 0%, #E0F2FE 48%, #CBD5E1 72%, #334155 100%)',
  },
  {
    id: 'park-bench',
    name: 'पार्क बेंच · Park Bench',
    type: 'park-bench',
    planTier: 'free',
    primaryColor: '#16A34A',
    secondaryColor: '#38BDF8',
    accentColor: '#92400E',
    previewCss: 'linear-gradient(180deg, #38BDF8 0%, #BAE6FD 42%, #22C55E 68%, #14532D 100%)',
  },
  {
    id: 'living-sofa',
    name: 'लिविंग रूम सोफा · Living Sofa',
    type: 'living-sofa',
    planTier: 'free',
    primaryColor: '#F5F5F4',
    secondaryColor: '#0F766E',
    accentColor: '#F59E0B',
    previewCss: 'linear-gradient(180deg, #FEF3C7 0%, #E7E5E4 54%, #0F766E 80%, #44403C 100%)',
  },
  {
    id: 'train-seat',
    name: 'ट्रेन सीट · Train Window Seat',
    type: 'train-seat',
    planTier: 'free',
    primaryColor: '#0284C7',
    secondaryColor: '#1D4ED8',
    accentColor: '#FDE68A',
    previewCss: 'linear-gradient(180deg, #38BDF8 0%, #22C55E 48%, #1E40AF 76%, #1E293B 100%)',
  },
  {
    id: 'desi-dhaba',
    name: 'देसी ढाबा · Desi Dhaba',
    type: 'desi-dhaba',
    planTier: 'free',
    primaryColor: '#EA580C',
    secondaryColor: '#FACC15',
    accentColor: '#7C2D12',
    previewCss: 'linear-gradient(180deg, #1E1B4B 0%, #9A3412 48%, #F59E0B 74%, #451A03 100%)',
  },
  {
    id: 'talk-show',
    name: 'टॉक शो · Talk Show Stage',
    type: 'talk-show',
    planTier: 'free',
    primaryColor: '#1E3A8A',
    secondaryColor: '#7C3AED',
    accentColor: '#FACC15',
    previewCss: 'linear-gradient(135deg, #0F172A 0%, #1E3A8A 46%, #7C3AED 82%, #F59E0B 100%)',
  },
  {
    id: 'rooftop-evening',
    name: 'रूफ़टॉप शाम · Rooftop Evening',
    type: 'rooftop-evening',
    planTier: 'free',
    primaryColor: '#1E1B4B',
    secondaryColor: '#EA580C',
    accentColor: '#FDE047',
    previewCss: 'linear-gradient(180deg, #0F172A 0%, #4C1D95 44%, #EA580C 74%, #1E293B 100%)',
  },
  {
    id: 'transparent-alpha',
    name: 'Transparent',
    type: 'transparent',
    planTier: 'free',
    primaryColor: 'transparent',
    secondaryColor: 'transparent',
    previewCss:
      'linear-gradient(45deg, #CBD5E1 25%, transparent 25%), linear-gradient(-45deg, #CBD5E1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #CBD5E1 75%), linear-gradient(-45deg, transparent 75%, #CBD5E1 75%)',
  },
];

export const REAL_OUTFIT_PRESETS: RealOutfitPreset[] = [
  {
    id: 'default',
    label: 'Character Default',
    hindiLabel: 'डिफ़ॉल्ट पोशाक',
    shortDesc: 'Original outfit style designed for the character',
    primaryColor: '#2563EB',
    secondaryColor: '#F8FAFC',
    accentColor: '#F59E0B',
    pantsColor: '#1E293B',
    requiresSubscription: false,
  },
  {
    id: 'kurta-pajama',
    label: 'Kurta Pajama + Nehru Jacket',
    hindiLabel: 'कुर्ता पजामा + जैकेट',
    shortDesc: 'Layered cotton kurta with collar, buttons & sleeveless Nehru vest',
    primaryColor: '#F59E0B',
    secondaryColor: '#9A3412',
    accentColor: '#FDE68A',
    pantsColor: '#F8FAFC',
    recommendedGender: 'male',
    requiresSubscription: true,
  },
  {
    id: 'saree-drape',
    label: 'Silk Zari Saree',
    hindiLabel: 'ज़री सिल्क साड़ी',
    shortDesc: 'Draped pleated saree skirt with golden border & shoulder pallu',
    primaryColor: '#DC2626',
    secondaryColor: '#FACC15',
    accentColor: '#FDE047',
    pantsColor: '#991B1B',
    recommendedGender: 'female',
    requiresSubscription: true,
  },
  {
    id: 'lehenga-choli',
    label: 'Bridal Lehenga Choli',
    hindiLabel: 'लहंगा चोली',
    shortDesc: 'Flared festive lehenga skirt, embroidered blouse & flowing dupatta',
    primaryColor: '#DB2777',
    secondaryColor: '#FBBF24',
    accentColor: '#FDE68A',
    pantsColor: '#BE185D',
    recommendedGender: 'female',
    requiresSubscription: true,
  },
  {
    id: 'sherwani',
    label: 'Royal Sherwani',
    hindiLabel: 'शाही शेरवानी',
    shortDesc: 'Mandarin-collar royal long coat with brass buttons & stole',
    primaryColor: '#FEF3C7',
    secondaryColor: '#991B1B',
    accentColor: '#D97706',
    pantsColor: '#F5EAD7',
    recommendedGender: 'male',
    requiresSubscription: true,
  },
  {
    id: 'denim-hoodie',
    label: 'Denim Jacket + Hoodie',
    hindiLabel: 'डेनिम जैकेट + हुडी',
    shortDesc: 'Layered blue denim open jacket over a warm pullover hoodie',
    primaryColor: '#1D4ED8',
    secondaryColor: '#F8FAFC',
    accentColor: '#93C5FD',
    pantsColor: '#1E293B',
    requiresSubscription: true,
  },
  {
    id: 'business-suit',
    label: 'Corporate Suit & Tie',
    hindiLabel: 'सूट-बूट और टाई',
    shortDesc: 'Tailored blazer lapels, crisp white shirt, silk necktie & pocket square',
    primaryColor: '#1E293B',
    secondaryColor: '#F8FAFC',
    accentColor: '#DC2626',
    pantsColor: '#0F172A',
    requiresSubscription: true,
  },
  {
    id: 'police-uniform',
    label: 'Khaki Police Uniform',
    hindiLabel: 'पुलिस खाकी वर्दी',
    shortDesc: 'Khaki uniform shirt, shoulder stars, chest pockets & leather Sam Browne belt',
    primaryColor: '#A16207',
    secondaryColor: '#451A03',
    accentColor: '#FACC15',
    pantsColor: '#854D0E',
    requiresSubscription: true,
  },
  {
    id: 'doctor-coat',
    label: 'Doctor Coat + Stethoscope',
    hindiLabel: 'डॉक्टर कोट',
    shortDesc: 'Crisp white medical apron coat with collar, pocket & 3D stethoscope',
    primaryColor: '#F8FAFC',
    secondaryColor: '#0284C7',
    accentColor: '#1E293B',
    pantsColor: '#334155',
    requiresSubscription: true,
  },
  {
    id: 'sports-jersey',
    label: 'Cricket / Sports Jersey',
    hindiLabel: 'स्पोर्ट्स जर्सी',
    shortDesc: 'Team India athletic jersey with shoulder stripes, collar & chest crest',
    primaryColor: '#0284C7',
    secondaryColor: '#F97316',
    accentColor: '#FACC15',
    pantsColor: '#0369A1',
    requiresSubscription: true,
  },
  {
    id: 'farmer-dhoti',
    label: 'Kisan Dhoti-Kurta + Gamcha',
    hindiLabel: 'किसान धोती-कुर्ता + गमछा',
    shortDesc: 'Traditional cotton kurta, draped white dhoti & checkered shoulder gamcha',
    primaryColor: '#F8FAFC',
    secondaryColor: '#DC2626',
    accentColor: '#16A34A',
    pantsColor: '#F1F5F9',
    requiresSubscription: true,
  },
];

export function getRealOutfitPreset(outfitId?: RealOutfitId | null): RealOutfitPreset {
  return REAL_OUTFIT_PRESETS.find((o) => o.id === outfitId) ?? REAL_OUTFIT_PRESETS[0];
}

export const SCENIC_ENVIRONMENT_IDS: ReadonlySet<string> = new Set([
  'village-chabutra',
  'village-farm',
  'home-interior',
  'village-charpai',
  'bedroom-palang',
  'tea-stall',
  'school-classroom',
  'temple-courtyard',
  'jungle-river',
  'market-street',
  'coffee-shop',
  'podcast-studio',
  'restaurant-dinner',
  'modern-office',
  'park-bench',
  'living-sofa',
  'train-seat',
  'desi-dhaba',
  'talk-show',
  'rooftop-evening',
]);

export const FURNITURE_SEATING_SCENE_IDS: ReadonlySet<string> = new Set([
  'village-charpai',
  'bedroom-palang',
  'village-chabutra',
  'tea-stall',
  'coffee-shop',
  'podcast-studio',
  'restaurant-dinner',
  'modern-office',
  'park-bench',
  'living-sofa',
  'train-seat',
  'desi-dhaba',
  'talk-show',
  'rooftop-evening',
]);

export interface SceneCharacterPose {
  x: number;
  y: number;
  z: number;
  rotY: number;
}

export interface SceneSeatingLayout {
  soloSit: SceneCharacterPose;
  soloStand: SceneCharacterPose;
  duetLeftSit: SceneCharacterPose;
  duetLeftStand: SceneCharacterPose;
  duetRightSit: SceneCharacterPose;
  duetRightStand: SceneCharacterPose;
}

/**
 * Grounded seat & stand alignment coordinates matched directly to 3D furniture
 * built in src/engine/sceneEnvironment3D.ts so models sit cleanly on chairs,
 * benches, or sofas and standing partners never clip inside tables/chairs.
 */
export const SCENE_SEATING_LAYOUTS: Record<string, SceneSeatingLayout> = {
  'coffee-shop': {
    soloSit: { x: -0.64, y: 0, z: -0.2, rotY: 0.28 },
    soloStand: { x: 0.96, y: 0, z: -0.02, rotY: -0.24 },
    duetLeftSit: { x: -0.64, y: 0, z: -0.2, rotY: 0.32 },
    duetLeftStand: { x: -0.98, y: 0, z: -0.02, rotY: 0.26 },
    duetRightSit: { x: 0.64, y: 0, z: -0.2, rotY: -0.32 },
    duetRightStand: { x: 0.98, y: 0, z: -0.02, rotY: -0.26 },
  },
  'podcast-studio': {
    soloSit: { x: -0.52, y: 0, z: -0.24, rotY: 0.16 },
    soloStand: { x: 0.98, y: 0, z: 0.04, rotY: -0.22 },
    duetLeftSit: { x: -0.52, y: 0, z: -0.24, rotY: 0.2 },
    duetLeftStand: { x: -1.02, y: 0, z: 0.04, rotY: 0.24 },
    duetRightSit: { x: 0.52, y: 0, z: -0.24, rotY: -0.2 },
    duetRightStand: { x: 1.02, y: 0, z: 0.04, rotY: -0.24 },
  },
  'restaurant-dinner': {
    soloSit: { x: -0.64, y: 0, z: -0.18, rotY: 0.3 },
    soloStand: { x: 0.96, y: 0, z: -0.02, rotY: -0.24 },
    duetLeftSit: { x: -0.64, y: 0, z: -0.18, rotY: 0.32 },
    duetLeftStand: { x: -0.98, y: 0, z: -0.02, rotY: 0.26 },
    duetRightSit: { x: 0.64, y: 0, z: -0.18, rotY: -0.32 },
    duetRightStand: { x: 0.98, y: 0, z: -0.02, rotY: -0.26 },
  },
  'modern-office': {
    soloSit: { x: -0.52, y: 0, z: -0.24, rotY: 0.16 },
    soloStand: { x: 0.98, y: 0, z: 0.04, rotY: -0.22 },
    duetLeftSit: { x: -0.52, y: 0, z: -0.24, rotY: 0.2 },
    duetLeftStand: { x: -1.02, y: 0, z: 0.04, rotY: 0.24 },
    duetRightSit: { x: 0.52, y: 0, z: -0.24, rotY: -0.2 },
    duetRightStand: { x: 1.02, y: 0, z: 0.04, rotY: -0.24 },
  },
  'park-bench': {
    soloSit: { x: 0, y: 0, z: -0.14, rotY: 0 },
    soloStand: { x: 0.86, y: 0, z: 0.18, rotY: -0.2 },
    duetLeftSit: { x: -0.42, y: 0, z: -0.14, rotY: 0.18 },
    duetLeftStand: { x: -0.88, y: 0, z: 0.18, rotY: 0.22 },
    duetRightSit: { x: 0.42, y: 0, z: -0.14, rotY: -0.18 },
    duetRightStand: { x: 0.88, y: 0, z: 0.18, rotY: -0.22 },
  },
  'living-sofa': {
    soloSit: { x: 0, y: 0, z: -0.2, rotY: 0 },
    soloStand: { x: 0.98, y: 0, z: 0.06, rotY: -0.22 },
    duetLeftSit: { x: -0.42, y: 0, z: -0.2, rotY: 0.18 },
    duetLeftStand: { x: -1.0, y: 0, z: 0.06, rotY: 0.24 },
    duetRightSit: { x: 0.42, y: 0, z: -0.2, rotY: -0.18 },
    duetRightStand: { x: 1.0, y: 0, z: 0.06, rotY: -0.24 },
  },
  'train-seat': {
    soloSit: { x: -0.62, y: 0, z: -0.14, rotY: 0.26 },
    soloStand: { x: 0.18, y: 0, z: 0.26, rotY: -0.12 },
    duetLeftSit: { x: -0.62, y: 0, z: -0.14, rotY: 0.28 },
    duetLeftStand: { x: -0.26, y: 0, z: 0.26, rotY: 0.14 },
    duetRightSit: { x: 0.62, y: 0, z: -0.14, rotY: -0.28 },
    duetRightStand: { x: 0.26, y: 0, z: 0.26, rotY: -0.14 },
  },
  'desi-dhaba': {
    soloSit: { x: -0.42, y: 0, z: -0.22, rotY: 0.16 },
    soloStand: { x: 0.96, y: 0, z: 0.06, rotY: -0.24 },
    duetLeftSit: { x: -0.42, y: 0, z: -0.22, rotY: 0.2 },
    duetLeftStand: { x: -0.96, y: 0, z: 0.06, rotY: 0.24 },
    duetRightSit: { x: 0.42, y: 0, z: -0.22, rotY: -0.2 },
    duetRightStand: { x: 0.96, y: 0, z: 0.06, rotY: -0.24 },
  },
  'talk-show': {
    soloSit: { x: -0.64, y: 0, z: -0.16, rotY: 0.24 },
    soloStand: { x: 0.96, y: 0, z: 0.02, rotY: -0.24 },
    duetLeftSit: { x: -0.64, y: 0, z: -0.16, rotY: 0.28 },
    duetLeftStand: { x: -0.98, y: 0, z: 0.02, rotY: 0.26 },
    duetRightSit: { x: 0.64, y: 0, z: -0.16, rotY: -0.28 },
    duetRightStand: { x: 0.98, y: 0, z: 0.02, rotY: -0.26 },
  },
  'rooftop-evening': {
    soloSit: { x: -0.64, y: 0, z: -0.18, rotY: 0.28 },
    soloStand: { x: 0.96, y: 0, z: -0.02, rotY: -0.24 },
    duetLeftSit: { x: -0.64, y: 0, z: -0.18, rotY: 0.3 },
    duetLeftStand: { x: -0.98, y: 0, z: -0.02, rotY: 0.26 },
    duetRightSit: { x: 0.64, y: 0, z: -0.18, rotY: -0.3 },
    duetRightStand: { x: 0.98, y: 0, z: -0.02, rotY: -0.26 },
  },
};

export function resolveSceneCharacterPlacement(
  backgroundId: string | undefined | null,
  isDuet: boolean,
  slot: 'left' | 'right',
  action: ActionType | undefined | null
): SceneCharacterPose {
  const isSeated = isSeatedActionType(action);
  const layout = backgroundId ? SCENE_SEATING_LAYOUTS[backgroundId] : undefined;
  if (layout) {
    if (!isDuet) {
      return isSeated ? layout.soloSit : layout.soloStand;
    }
    if (slot === 'left') {
      return isSeated ? layout.duetLeftSit : layout.duetLeftStand;
    }
    return isSeated ? layout.duetRightSit : layout.duetRightStand;
  }
  return {
    x: isDuet ? (slot === 'left' ? -0.68 : 0.68) : 0,
    y: 0,
    z: 0,
    rotY: isDuet ? (slot === 'left' ? 0.24 : -0.24) : 0,
  };
}

export function isScenicEnvironmentBackground(backgroundId?: string | null): boolean {
  return Boolean(backgroundId && SCENIC_ENVIRONMENT_IDS.has(backgroundId));
}

export function hasCustomSeatFurniture(backgroundId?: string | null): boolean {
  return Boolean(backgroundId && FURNITURE_SEATING_SCENE_IDS.has(backgroundId));
}

export function isSubscriptionActive(wallet?: CreditWalletState | null): boolean {
  if (!wallet) return false;
  if (wallet.accountTier !== 'paid') return false;
  if (wallet.subscription) {
    return wallet.subscription.status === 'active' && wallet.subscription.expiresAtMs > Date.now();
  }
  return wallet.planId === 'monthly' || wallet.planId === 'yearly';
}

export const SUBSCRIPTION_PLANS: PlanDefinition[] = [
  {
    id: 'free',
    name: 'Preview Account (Locked Studio)',
    priceMonthly: '₹0',
    maxRecordingSec: 60,
    dailyExportLimit: 0,
    allow1080p: false,
    allowPremiumBackgrounds: false,
    allowCustomGlb: false,
    features: [
      'Sign in & explore all 32 3D characters in live Studio preview',
      '10 Real Layered 3D Outfits locked until subscription',
      '10 Village / Home / Charpai / Palang 3D scenes locked',
      'Hand-held Tools, Work Animations, HD Video Export & Image-to-3D require active plan',
    ],
  },
  {
    id: 'premium',
    name: 'Pro Creator Subscription',
    priceMonthly: '₹299/30d',
    maxRecordingSec: 60,
    dailyExportLimit: 50,
    allow1080p: true,
    allowPremiumBackgrounds: true,
    allowCustomGlb: true,
    features: [
      'Monthly (₹299 / 30 days) or Yearly (₹2,999 / 365 days) full studio unlock',
      'Unlocks all 10 Real Layered 3D Outfits (Saree, Kurta, Police, Doctor, Suit & more)',
      'Unlocks 10 Scenic 3D Scenes (Chabutra, Farm, Home, Charpai, Palang & more)',
      'Unlocks 10 Hand Tools + Work Actions, 1080p Export, Image-to-3D & Pro AI TTS',
      'Includes 1,000 monthly credits (Video Export & Image-to-3D = 20 credits each)',
    ],
  },
];

let registeredCustomCharacters: CharacterConfig[] = [];

export function getCustomRigSubjectKind(rig?: CustomRigModel | null): 'human' | 'animal' | 'object' {
  if (!rig) return 'human';
  if (rig.traits?.subjectKind === 'object') return 'object';
  if (rig.traits?.subjectKind === 'animal' || rig.species === 'animal') return 'animal';
  return 'human';
}

export function customRigToCharacterConfig(rig: CustomRigModel): CharacterConfig {
  const defaultReaction = rig.traits.defaultReaction || 'funny';
  const baseEmotion = getBaseEmotionForReaction(defaultReaction);
  const accent = rig.palette.outfitAccent || '#FF4D3D';
  const subjectKind = getCustomRigSubjectKind(rig);
  const effectiveRealOutfit =
    rig.realOutfitId ??
    (subjectKind === 'human' && rig.traits.detectedRealOutfitId
      ? rig.traits.detectedRealOutfitId
      : 'default');
  return {
    id: rig.id,
    name: rig.name || (subjectKind === 'object' ? rig.traits.objectLabel || 'My 3D Model' : 'My 3D Model'),
    emotion: baseEmotion,
    defaultReaction,
    archetype:
      subjectKind === 'animal' && rig.traits.animalArchetype
        ? rig.traits.animalArchetype
        : baseEmotion,
    speciesGroup: subjectKind === 'animal' ? 'animal' : subjectKind === 'object' ? 'human' : 'human',
    emotionLabel:
      subjectKind === 'object' || rig.traits.useOriginalCutout
        ? 'Photo Cutout 3D'
        : subjectKind === 'animal'
          ? `3D ${(rig.traits.animalArchetype || 'Animal').replace(/^./, (c) => c.toUpperCase())}`
          : rig.mode === 'photo-3d'
            ? 'Photo Face 3D'
            : 'Stylized 3D',
    tagline:
      rig.analysisSummary ||
      'Custom Image-to-3D rigged character — Walk, Run, Dance, Jump & Talk.',
    description:
      'Generated from uploaded image with auto-rigged joints, 3D lip sync, and full-body actions.',
    featured: false,
    planTier: 'free',
    accentColor: accent,
    stageBackdrop: `linear-gradient(155deg, ${rig.palette.outfitColor || '#1E293B'} 0%, ${accent} 100%)`,
    skinColor: rig.palette.skinColor || '#F4C7A1',
    outfitColor: rig.palette.outfitColor || '#2563EB',
    outfitAccent: accent,
    hairColor: rig.palette.hairColor || '#1E293B',
    eyeColor: rig.palette.eyeColor || '#1E293B',
    cheekColor: rig.palette.cheekColor || '#FB7185',
    searchKeywords: [
      'custom',
      'photo',
      'image to 3d',
      rig.name.toLowerCase(),
      subjectKind,
      ...(rig.traits.animalArchetype ? [rig.traits.animalArchetype] : []),
    ],
    realOutfitId: effectiveRealOutfit,
    customRig: rig,
  };
}

let registeredRemoteCharacters: CharacterConfig[] = [];

export function setRegisteredCustomCharacters(models: CustomRigModel[]): void {
  registeredCustomCharacters = models.map(customRigToCharacterConfig);
}

export function getRegisteredCustomCharacters(): CharacterConfig[] {
  return registeredCustomCharacters;
}

export function setRegisteredRemoteCharacters(models: CharacterConfig[]): void {
  registeredRemoteCharacters = models;
}

export function getRegisteredRemoteCharacters(): CharacterConfig[] {
  return registeredRemoteCharacters;
}

export function getCharacterById(id: string): CharacterConfig {
  return (
    registeredCustomCharacters.find((c) => c.id === id) ??
    registeredRemoteCharacters.find((c) => c.id === id) ??
    CHARACTERS.find((c) => c.id === id) ??
    CHARACTERS[1]
  );
}

export function getBackgroundById(id: string): BackgroundPreset {
  return BACKGROUND_PRESETS.find((b) => b.id === id) ?? BACKGROUND_PRESETS[0];
}

export const VIDEO_COLOR_FILTERS: Array<{
  id: import('../types/talk3d').VideoColorFilter;
  label: string;
  hindiLabel: string;
  swatch: string;
}> = [
  { id: 'none', label: 'Natural', hindiLabel: 'सादा', swatch: 'linear-gradient(135deg,#E2E8F0,#94A3B8)' },
  { id: 'cinematic', label: 'Cinematic', hindiLabel: 'सिनेमा', swatch: 'linear-gradient(135deg,#0F172A,#F59E0B)' },
  { id: 'vibrant', label: 'Vibrant Pop', hindiLabel: 'रंगीन', swatch: 'linear-gradient(135deg,#EC4899,#38BDF8)' },
  { id: 'warm-podcast', label: 'Warm Studio', hindiLabel: 'गोल्डन', swatch: 'linear-gradient(135deg,#B45309,#FDE68A)' },
  { id: 'moody-dark', label: 'Moody Dark', hindiLabel: 'डार्क', swatch: 'linear-gradient(135deg,#020617,#475569)' },
  { id: 'vintage', label: 'Retro Film', hindiLabel: 'विंटेज', swatch: 'linear-gradient(135deg,#78350F,#D6D3D1)' },
];

export const PARTICLE_EFFECTS: Array<{
  id: import('../types/talk3d').ParticleEffectType;
  label: string;
  hindiLabel: string;
}> = [
  { id: 'none', label: 'No VFX', hindiLabel: 'सादा' },
  { id: 'sparkles', label: 'Sparkles', hindiLabel: 'चमक' },
  { id: 'hearts', label: 'Hearts', hindiLabel: 'दिल' },
  { id: 'confetti', label: 'Confetti', hindiLabel: 'जश्न' },
  { id: 'snow', label: 'Snow', hindiLabel: 'बर्फ़' },
  { id: 'gold-dust', label: 'Gold Dust', hindiLabel: 'गोल्ड' },
];

export const WARDROBE_OUTFIT_SWATCHES = [
  '#FF4D3D',
  '#2563EB',
  '#0F766E',
  '#7C3AED',
  '#DB2777',
  '#D97706',
  '#111827',
  '#F8FAFC',
];

export const WARDROBE_HAIR_SWATCHES = [
  '#18181B',
  '#451A03',
  '#92400E',
  '#D97706',
  '#D6D9E0',
  '#DC2626',
  '#7C3AED',
  '#0284C7',
];

export const WARDROBE_SKIN_SWATCHES = [
  '#FBE0D0',
  '#F4C7A1',
  '#E5AD84',
  '#C6865A',
  '#8D5524',
  '#4ADE80',
  '#38BDF8',
  '#F9A8D4',
];

export function applyAppearanceOverride(
  char: CharacterConfig,
  override?: import('../types/talk3d').CharacterAppearanceOverride | null
): CharacterConfig {
  if (!override) return char;
  const hasRealOutfit = Boolean(override.realOutfitId && override.realOutfitId !== 'default');
  const hasAny =
    override.outfitColor ||
    override.outfitAccent ||
    override.bottomColor ||
    override.shoeColor ||
    override.hairColor ||
    override.skinColor ||
    override.eyeColor ||
    override.gender !== undefined ||
    override.outfitType !== undefined ||
    hasRealOutfit ||
    override.hairPreset !== undefined ||
    override.hasGlasses !== undefined ||
    override.glassesStyle !== undefined ||
    override.glassesColor !== undefined ||
    override.headwear !== undefined ||
    override.showEarrings !== undefined ||
    override.showNecklace !== undefined ||
    override.showBindi !== undefined ||
    override.showWatch !== undefined ||
    override.chestSize !== undefined ||
    override.waistSize !== undefined ||
    override.hipSize !== undefined ||
    override.shoulderSize !== undefined ||
    override.heightScale !== undefined ||
    override.headScale !== undefined;
  if (!hasAny) return char;

  const outfitPreset = hasRealOutfit ? getRealOutfitPreset(override.realOutfitId) : null;
  const outfitColor = override.outfitColor || outfitPreset?.primaryColor || char.outfitColor;
  const outfitAccent = override.outfitAccent || outfitPreset?.secondaryColor || char.outfitAccent;
  const hairColor = override.hairColor || char.hairColor;
  const skinColor = override.skinColor || char.skinColor;
  const eyeColor = override.eyeColor || char.eyeColor;
  const mergedOverride = {
    ...(char.appearanceOverride ?? {}),
    ...override,
  };

  let nextCustomRig = char.customRig;
  if (char.customRig) {
    const mappedHairStyle =
      override.hairPreset === 'bald'
        ? 'bald'
        : override.hairPreset === 'bun' || override.hairPreset === 'ponytail'
          ? 'bun'
          : override.hairPreset === 'long_straight' ||
              override.hairPreset === 'long_wavy' ||
              override.hairPreset === 'bob'
            ? 'long'
            : override.hairPreset === 'quiff' || override.hairPreset === 'curly'
              ? 'spiky'
              : override.hairPreset
                ? 'short'
                : char.customRig.traits.hairStyle;

    nextCustomRig = {
      ...char.customRig,
      palette: {
        ...char.customRig.palette,
        skinColor,
        hairColor,
        outfitColor,
        outfitAccent,
        ...(override.bottomColor
          ? { pantsColor: override.bottomColor }
          : outfitPreset
            ? { pantsColor: outfitPreset.pantsColor }
            : {}),
        eyeColor,
      },
      traits: {
        ...char.customRig.traits,
        ...(override.gender ? { gender: override.gender } : {}),
        ...(override.outfitType ? { outfitType: override.outfitType } : {}),
        ...(override.hairPreset
          ? { hairPreset: override.hairPreset, hairStyle: mappedHairStyle }
          : {}),
        ...(override.hasGlasses !== undefined ? { hasGlasses: override.hasGlasses } : {}),
      },
    };
  }

  let nextGeneratedSpec = char.generatedSpec;
  if (char.generatedSpec) {
    nextGeneratedSpec = {
      ...char.generatedSpec,
      ...(override.skinColor
        ? char.generatedSpec.kind === 'animal'
          ? { furColor: override.skinColor }
          : { skinTone: override.skinColor }
        : {}),
      ...(override.hairColor
        ? char.generatedSpec.kind === 'animal'
          ? { hairColor: override.hairColor, furSecondaryColor: override.hairColor }
          : { hairColor: override.hairColor }
        : {}),
      ...(override.eyeColor ? { eyeColor: override.eyeColor } : {}),
      ...(override.outfitColor ? { outfitColor: override.outfitColor } : {}),
      ...(override.outfitAccent ? { outfitAccent: override.outfitAccent } : {}),
      ...(override.bottomColor ? { bottomColor: override.bottomColor } : {}),
      ...(override.shoeColor ? { shoeColor: override.shoeColor } : {}),
      ...(override.glassesStyle !== undefined
        ? { glassesStyle: override.glassesStyle }
        : override.hasGlasses !== undefined
          ? { glassesStyle: override.hasGlasses ? 'round' : 'none' }
          : {}),
      ...(override.glassesColor ? { glassesColor: override.glassesColor } : {}),
      ...(override.headwear !== undefined ? { headwear: override.headwear } : {}),
      ...(override.showEarrings !== undefined ? { showEarrings: override.showEarrings } : {}),
      ...(override.showNecklace !== undefined ? { showNecklace: override.showNecklace } : {}),
      ...(override.showBindi !== undefined ? { showBindi: override.showBindi } : {}),
      ...(override.showWatch !== undefined ? { showWatch: override.showWatch } : {}),
      ...(override.chestSize !== undefined ? { chestSize: override.chestSize } : {}),
      ...(override.waistSize !== undefined ? { waistSize: override.waistSize } : {}),
      ...(override.hipSize !== undefined ? { hipSize: override.hipSize } : {}),
      ...(override.shoulderSize !== undefined ? { shoulderSize: override.shoulderSize } : {}),
      ...(override.heightScale !== undefined ? { heightScale: override.heightScale } : {}),
    };
  }

  return {
    ...char,
    skinColor,
    outfitColor,
    outfitAccent,
    hairColor,
    eyeColor,
    realOutfitId: override.realOutfitId ?? char.realOutfitId ?? 'default',
    glbUrl: undefined,
    customRig: nextCustomRig,
    generatedSpec: nextGeneratedSpec,
    appearanceOverride: mergedOverride,
  };
}

export function getCharacterAppearanceKey(char: CharacterConfig): string {
  const rigTraits = char.customRig?.traits;
  const gen = char.generatedSpec;
  const ov = char.appearanceOverride;
  return [
    char.id,
    char.glbUrl ?? '',
    char.realOutfitId ?? 'default',
    char.skinColor,
    char.outfitColor,
    char.outfitAccent,
    char.hairColor,
    char.eyeColor,
    rigTraits?.gender ?? '',
    rigTraits?.outfitType ?? '',
    rigTraits?.hairPreset ?? '',
    rigTraits?.hasGlasses ? '1' : '0',
    char.customRig?.mode ?? '',
    rigTraits?.subjectKind ?? '',
    rigTraits?.animalArchetype ?? '',
    rigTraits?.useOriginalCutout ? '1' : '0',
    gen
      ? `${gen.chassis ?? 'classic-skinned'}:${gen.kind}:${gen.gender}:${gen.species}:${gen.bodyShape}:${gen.faceShape}:${gen.skinTone}:${gen.hairStyle}:${gen.hairColor}:${gen.eyeColor}:${gen.outfitStyle}:${gen.outfitColor}:${gen.outfitAccent}:${gen.bottomStyle ?? 'auto'}:${gen.bottomColor ?? ''}:${gen.shoeStyle ?? 'sneakers'}:${gen.shoeColor ?? ''}:${gen.glassesStyle ?? 'none'}:${gen.glassesColor ?? ''}:${gen.headwear ?? 'none'}:${gen.showEarrings ? 1 : 0}:${gen.showNecklace ? 1 : 0}:${gen.showBindi ? 1 : 0}:${gen.showWatch ? 1 : 0}:${gen.accessory}:${gen.furColor}:${gen.furSecondaryColor}:${gen.chestSize ?? 1}:${gen.waistSize ?? 1}:${gen.hipSize ?? 1}:${gen.shoulderSize ?? 1}:${gen.heightScale ?? 1}`
      : '',
    ov ? `${ov.bottomColor ?? ''}:${ov.shoeColor ?? ''}:${ov.glassesStyle ?? (ov.hasGlasses ? 'round' : '')}:${ov.glassesColor ?? ''}:${ov.headwear ?? ''}:${ov.showEarrings ? 1 : 0}:${ov.showNecklace ? 1 : 0}:${ov.showBindi ? 1 : 0}:${ov.showWatch ? 1 : 0}:${ov.chestSize ?? 1}:${ov.waistSize ?? 1}:${ov.hipSize ?? 1}:${ov.shoulderSize ?? 1}:${ov.heightScale ?? 1}:${ov.headScale ?? 1}` : '',
  ].join('|');
}

