import type { DuetConfig, ReactionType, SubtitleSegment, TimelineCue } from '../types/talk3d';

export interface DialogueReactionMatch {
  reaction: ReactionType;
  confidence: number;
  matchedTerm: string;
}

interface ReactionRule {
  reaction: ReactionType;
  /** Exact Unicode substrings checked directly (great for Devanagari & emojis). */
  unicodeTerms: string[];
  /** ASCII / Roman Hinglish / English words & short phrases checked with safe word boundaries. */
  latinTerms: string[];
  /** Base weight per hit. */
  weight: number;
}

const REACTION_RULES: ReactionRule[] = [
  {
    reaction: 'laughing',
    unicodeTerms: [
      '😂', '🤣', '😆', '😹', 'हंस', 'हँस', 'हाहा', 'हीही', 'मजाक', 'मज़ाक', 'चुटकुला', 'जोक', 'कॉमेडी', 'हंसी', 'हँसी', 'पेट पकड़',
    ],
    latinTerms: [
      'haha', 'hehe', 'hihi', 'hahaha', 'lol', 'lmao', 'rofl', 'hilarious', 'laugh', 'laughing', 'joke', 'jokes',
      'comedy', 'hans', 'hansi', 'mazaak', 'mazak', 'chutkula', 'haso', 'hasna', 'has raha', 'has rahi',
    ],
    weight: 2.2,
  },
  {
    reaction: 'crying',
    unicodeTerms: [
      '😭', '😢', '😥', '🥹', 'रो रहा', 'रो रही', 'रोने', 'आंसू', 'आँसू', 'बिलख', 'फूट-फूट', 'रुला', 'रो पड़ा', 'रो पड़ी',
    ],
    latinTerms: [
      'cry', 'crying', 'cried', 'tears', 'sobbing', 'sob', 'weep', 'weeping', 'aansu', 'ro raha', 'ro rahi',
      'rona', 'rula', 'ro pada', 'ro padi',
    ],
    weight: 2.3,
  },
  {
    reaction: 'angry',
    unicodeTerms: [
      '😡', '🤬', '😠', '💢', 'गुस्सा', 'क्रोध', 'नाराज', 'नाराज़', 'चिल्ला', 'बकवास', 'चुप', 'पागल', 'बेवकूफ',
      'नालायक', 'गधे', 'धमकी', 'बदला', 'मारूंगा', 'मारूँगा', 'पीट', 'लड़ाई', 'झगड़ा', 'बदतमीज', 'शर्म कर', 'हद हो गई',
    ],
    latinTerms: [
      'angry', 'mad', 'furious', 'rage', 'hate', 'shut up', 'stupid', 'idiot', 'nonsense', 'rubbish', 'damn',
      'fight', 'gussa', 'krodh', 'naraaz', 'naraz', 'bakwas', 'chup', 'pagal', 'bewakoof', 'nalayak', 'badtameez',
      'dhamki', 'badla', 'jhagda', 'ladai', 'marunga', 'sharam',
    ],
    weight: 2.1,
  },
  {
    reaction: 'scared',
    unicodeTerms: [
      '😨', '😰', '😱', '👻', 'डर', 'खौफ', 'ख़ौफ़', 'भूत', 'चुड़ैल', 'बचाओ', 'खतरा', 'ख़तरा', 'घबरा', 'कांप', 'काँप', 'भागो', 'भयानक',
    ],
    latinTerms: [
      'scared', 'afraid', 'fear', 'ghost', 'horror', 'terrified', 'panic', 'danger', 'creepy', 'run away', 'help me',
      'dar', 'darr', 'darr lag', 'dar lag', 'khauf', 'bhoot', 'chudail', 'bachao', 'khatra', 'ghabra', 'bhago', 'bhayanak',
    ],
    weight: 2.2,
  },
  {
    reaction: 'shocked',
    unicodeTerms: [
      '🤯', '😳', '😲', '😮', '😯', 'अरे बाप', 'ओह माय', 'हैरान', 'चौंक', 'यकीन नहीं', 'सच में', 'कसम से',
      'रुको!', 'रुको', 'क्या बात', 'क्या बोला', 'कैसे हो गया', 'बवाल', 'गजब', 'ग़ज़ब', 'कमाल कर', 'शॉक्ड', 'धमाका', 'हद है', 'ओह!',
    ],
    latinTerms: [
      'omg', 'whoa', 'woah', 'shocked', 'shocking', 'unbelievable', 'seriously', 'no way', 'what the', 'oh my god',
      'surprise', 'surprised', 'ruko', 'are baap', 'arre baap', 'baap re', 'yakeen nahi', 'sach mein', 'kasam se',
      'bawal', 'gajab', 'gazab', 'hairan', 'chaunk', 'dhamaka', 'wait what', 'hold on',
    ],
    weight: 1.9,
  },
  {
    reaction: 'sad',
    unicodeTerms: [
      '😔', '😞', '☹', '🙁', '💔', 'उदास', 'दुख', 'दुःख', 'दुखी', 'गम', 'ग़म', 'अकेला', 'अकेली', 'दिल टूट',
      'माफ', 'माफ़', 'सॉरी', 'सदमा', 'हार', 'मुश्किल', 'दर्द', 'परेशान', 'निराश', 'तन्हा', 'छोड़ दिया', 'याद आ',
    ],
    latinTerms: [
      'sad', 'sorry', 'heartbreak', 'heartbroken', 'alone', 'lonely', 'hurt', 'pain', 'miss you', 'depressed',
      'unhappy', 'failed', 'lost', 'regret', 'disappointed', 'udaas', 'udas', 'dukh', 'dukhi', 'gam', 'akela',
      'akeli', 'dil toot', 'maaf', 'dard', 'pareshan', 'nirash', 'tanha', 'yaad aa', 'chhod diya',
    ],
    weight: 1.8,
  },
  {
    reaction: 'love',
    unicodeTerms: [
      '❤', '😍', '🥰', '😘', '💖', '💕', '🙏', 'प्यार', 'इश्क', 'इश्क़', 'दिल', 'मोहब्बत', 'जानू', 'सोना',
      'प्यारा', 'प्यारी', 'शुक्रिया', 'धन्यवाद', 'आशीर्वाद', 'जय श्री', 'जय ', 'भक्ति', 'भगवान', 'प्रणाम',
      'नमस्ते', 'नमस्कार', 'खूबसूरत', 'वाह', 'अच्छा लगा', 'दोस्ती', 'सलाम', 'सुकून',
    ],
    latinTerms: [
      'love', 'lovely', 'cute', 'sweet', 'darling', 'heart', 'beautiful', 'blessed', 'thank you', 'thanks',
      'pranam', 'namaste', 'namaskar', 'pyar', 'pyaar', 'ishq', 'mohabbat', 'dil', 'jaanu', 'janu', 'pyara',
      'pyari', 'shukriya', 'dhanyawad', 'aashirwad', 'jai shri', 'bhakti', 'bhagwan', 'khoobsurat', 'wah',
      'waah', 'dosti', 'best friend', 'amazing', 'sweetheart',
    ],
    weight: 1.7,
  },
  {
    reaction: 'party',
    unicodeTerms: [
      '🎉', '🥳', '🔥', '💃', '🕺', '🥂', '🎊', 'बधाई', 'मुबारक', 'जीत', 'जश्न', 'पार्टी', 'नाच', 'डांस',
      'सफलता', 'मजा आ', 'मज़ा आ', 'धूम', 'जबरदस्त', 'सुपर', 'चियर्स', 'ताली', 'शुरुआत', 'कमाल हो गया', 'जीत गए',
    ],
    latinTerms: [
      'party', 'congrats', 'congratulations', 'celebrate', 'celebration', 'win', 'won', 'winner', 'success',
      'dance', 'dancing', 'cheers', 'woohoo', 'hurray', 'lets go', 'boom', 'badhai', 'mubarak', 'jeet', 'jashn',
      'naach', 'safalta', 'maza aa', 'maja aa', 'dhoom', 'jabardast', 'zabardast', 'superhit', 'hit ho',
    ],
    weight: 1.8,
  },
  {
    reaction: 'sleepy',
    unicodeTerms: [
      '😴', '🥱', '💤', '😪', 'नींद', 'सो जा', 'सोने', 'थक', 'आलस', 'आलसी', 'सुस्त', 'बोर', 'उबासी', 'गुड नाइट', 'शुभ रात्रि', 'नींद आ',
    ],
    latinTerms: [
      'sleep', 'sleepy', 'sleeping', 'tired', 'lazy', 'bored', 'boring', 'yawn', 'nap', 'exhausted', 'good night',
      'neend', 'so ja', 'so raha', 'so rahi', 'thak', 'aalas', 'aalsi', 'sust', 'shubh ratri', 'ubasi',
    ],
    weight: 2.0,
  },
  {
    reaction: 'funny',
    unicodeTerms: [
      '😜', '🤪', '😝', '😎', '😏', 'अरे यार', 'मस्ती', 'टपोरी', 'जुगाड़', 'फनी', 'मजेदार', 'मज़ेदार', 'वैकेशन', 'छुट्टी', 'बकरी', 'होमवर्क', 'शरारत', 'धमाल', 'टेंशन नहीं', 'कमाल है',
    ],
    latinTerms: [
      'funny', 'goofy', 'silly', 'prank', 'meme', 'swag', 'desi', 'jugaad', 'masti', 'dhamaal', 'dhamal',
      'tapori', 'majedar', 'mazedar', 'arre yaar', 'are yaar', 'chill', 'vacation', 'chutti', 'tension mat',
      'bakri', 'homework', 'sharaarat', 'crazy',
    ],
    weight: 1.5,
  },
];

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const COMPILED_RULES = REACTION_RULES.map((rule) => ({
  ...rule,
  latinRegexes: rule.latinTerms.map((term) => ({
    term,
    regex: new RegExp(`(^|[^a-z0-9])${escapeRegExp(term)}($|[^a-z0-9])`, 'i'),
  })),
}));

/**
 * Analyzes a Hindi (Devanagari), Hinglish, or English dialogue line and returns
 * the best-matching facial/body reaction for Talking3D rigs.
 * Returns null if the line is neutral / has no clear emotional cue.
 */
export function detectReactionFromDialogue(text: string): DialogueReactionMatch | null {
  const raw = (text ?? '').trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();

  let bestReaction: ReactionType | null = null;
  let bestScore = 0;
  let bestTerm = '';

  for (const rule of COMPILED_RULES) {
    let score = 0;
    let firstTerm = '';

    for (const term of rule.unicodeTerms) {
      if (raw.includes(term) || lower.includes(term.toLowerCase())) {
        score += rule.weight;
        if (!firstTerm) firstTerm = term;
      }
    }

    for (const entry of rule.latinRegexes) {
      if (entry.regex.test(lower)) {
        score += rule.weight;
        if (!firstTerm) firstTerm = entry.term;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestReaction = rule.reaction;
      bestTerm = firstTerm;
    }
  }

  // Punctuation fallback / nuance boosts for dramatic dialogue without keywords
  const hasShockPunct = /\?!|!\?|!!/.test(raw);
  const hasQuestion = /\?/.test(raw);
  const hasExclaim = /!/.test(raw);
  const hasEllipsis = /\.{3}|…/.test(raw);

  if (bestReaction === null) {
    if (hasShockPunct) {
      return { reaction: 'shocked', confidence: 0.65, matchedTerm: '?!' };
    }
    if (hasEllipsis && raw.length >= 8) {
      return { reaction: 'sad', confidence: 0.45, matchedTerm: '...' };
    }
    if (hasExclaim && raw.length <= 28) {
      return { reaction: 'funny', confidence: 0.42, matchedTerm: '!' };
    }
    if (hasQuestion && raw.length <= 40) {
      return { reaction: 'shocked', confidence: 0.35, matchedTerm: '?' };
    }
    return null;
  }

  if (hasShockPunct && (bestReaction === 'shocked' || bestReaction === 'angry')) {
    bestScore += 0.6;
  }
  if (hasExclaim && (bestReaction === 'party' || bestReaction === 'laughing' || bestReaction === 'angry')) {
    bestScore += 0.35;
  }

  return {
    reaction: bestReaction,
    confidence: Math.min(1, Number((bestScore / 2.6).toFixed(2))),
    matchedTerm: bestTerm,
  };
}

/**
 * Checks whether the user placed an explicit Director timeline cue at or before `timeSec`
 * (within active range). Explicit Director cues always take precedence over auto dialogue reactions.
 */
export function hasExplicitDirectorCueAtTime(
  timeSec: number,
  timelineCues?: TimelineCue[]
): boolean {
  if (!timelineCues || timelineCues.length === 0) return false;
  for (const cue of timelineCues) {
    if (cue.timeSec <= timeSec + 0.02) {
      return true;
    }
  }
  return false;
}

export interface AutoReactionResolveParams {
  timeSec: number;
  speaker: 'left' | 'right';
  baseReaction: ReactionType;
  enabled: boolean;
  subtitles?: SubtitleSegment[];
  duet?: DuetConfig;
  timelineCues?: TimelineCue[];
  isDuet?: boolean;
  activeSpeaker?: 'left' | 'right' | 'both' | 'none';
}

/**
 * Finds the active dialogue text for a given speaker at `timeSec` (checking duet spans first,
 * then subtitles), and maps it to a ReactionType if `enabled` is true.
 * Falls back cleanly to `baseReaction` when neutral, disabled, or overridden by a Director cue.
 */
export function resolveAutoReactionAtTime(params: AutoReactionResolveParams): ReactionType {
  const {
    timeSec,
    speaker,
    baseReaction,
    enabled,
    subtitles,
    duet,
    timelineCues,
    isDuet = false,
    activeSpeaker = 'left',
  } = params;

  if (!enabled) return baseReaction;

  // User-defined Director cues always override automatic lead reaction
  if (speaker === 'left' && hasExplicitDirectorCueAtTime(timeSec, timelineCues)) {
    return baseReaction;
  }

  // Tiny tail padding so expressions linger naturally between phrases
  const tailPadSec = 0.22;

  // 1) In Duet mode, prefer per-speaker dialogue span transcript if available
  const spans = duet?.dialogueSpans;
  if (isDuet && spans && spans.length > 0) {
    const activeSpan = spans.find(
      (s) => s.speaker === speaker && timeSec >= s.startSec - 0.05 && timeSec <= s.endSec + tailPadSec
    );
    if (activeSpan?.text) {
      const detected = detectReactionFromDialogue(activeSpan.text);
      if (detected) return detected.reaction;
    }
    // If another speaker is talking right now and this speaker has no active span, keep baseReaction
    if (activeSpeaker !== speaker && activeSpeaker !== 'both') {
      return baseReaction;
    }
  }

  // 2) Fallback to active subtitle segment (covers solo TTS, uploaded audio transcripts, and duet subtitles)
  if (subtitles && subtitles.length > 0) {
    const isSpeakerSpeakingNow = !isDuet || activeSpeaker === speaker || activeSpeaker === 'both';
    if (isSpeakerSpeakingNow) {
      const seg = subtitles.find(
        (s) => timeSec >= s.startSec - 0.05 && timeSec <= s.endSec + tailPadSec
      );
      if (seg?.text) {
        const detected = detectReactionFromDialogue(seg.text);
        if (detected) return detected.reaction;
      }
    }
  }

  return baseReaction;
}

/**
 * Counts how many subtitle segments contain detectable emotional cues for UI summary badges.
 */
export function summarizeDialogueReactions(
  subtitles: SubtitleSegment[]
): Array<{ segmentId: string; reaction: ReactionType; text: string }> {
  const out: Array<{ segmentId: string; reaction: ReactionType; text: string }> = [];
  for (const seg of subtitles) {
    const hit = detectReactionFromDialogue(seg.text);
    if (hit) {
      out.push({ segmentId: seg.id, reaction: hit.reaction, text: seg.text });
    }
  }
  return out;
}
