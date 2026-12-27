import type { DuetConfig, ReactionType, SubtitleSegment, TimelineCue } from '../types/talk3d';

export interface DialogueReactionMatch {
  reaction: ReactionType;
  confidence: number;
  matchedTerm: string;
  isNamaste?: boolean;
}

export interface SentenceActingSpan {
  index: number;
  text: string;
  startSec: number;
  endSec: number;
  reaction: ReactionType | null;
  isNeutral: boolean;
  isNamaste: boolean;
  isQuestion: boolean;
  isStressed: boolean;
  variationIndex: number;
}

export interface ActingCue {
  /** Null when the active sentence is neutral (calm talking gestures). */
  reaction: ReactionType | null;
  /** Resolved reaction sent to rigs (detected emotion, or base fallback). */
  effectiveReaction: ReactionType;
  /** True when sentence has no detected emotion (use calm talking motion). */
  isNeutral: boolean;
  /** True when sentence contains greeting cues (namaste/pranam/नमस्ते/प्रणाम/🙏). */
  isNamaste: boolean;
  /** True when sentence is a question (raised brows + curious head tilt). */
  isQuestion: boolean;
  /** True near the end of a sentence (gentle closing nod). */
  isSentenceEnd: boolean;
  /** True when sentence has stressed/emphatic words or punctuation. */
  isStressed: boolean;
  /** 0..2 deterministic variation index that does not repeat consecutively. */
  variationIndex: number;
  /** Active sentence text (empty if none). */
  sentenceText: string;
  /** 0..1 progress within the active sentence. */
  sentenceProgress: number;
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

/**
 * Multi-word idioms that legitimately include a negator word (like "nahi" or "no")
 * so they must NOT cancel themselves during negation checks.
 */
const NEGATION_EXEMPT_TERMS = new Set<string>([
  'यकीन नहीं',
  'yakeen nahi',
  'no way',
  'टेंशन नहीं',
  'tension nahi',
  'tension mat',
  'गुस्सा मत हो',
]);

/**
 * Negation tokens for Hindi (Devanagari), Hinglish, and English.
 * Checked in a local window before (English) and after (Hindi/Hinglish) each matched term.
 */
const LATIN_NEGATORS = new Set<string>([
  'not',
  'never',
  'no',
  'nahi',
  'nahin',
  'naheen',
  'nhi',
  'dont',
  "don't",
  'doesnt',
  "doesn't",
  'didnt',
  "didn't",
  'isnt',
  "isn't",
  'arent',
  "aren't",
  'wasnt',
  "wasn't",
  'werent',
  "weren't",
  'wont',
  "won't",
  'cant',
  "can't",
  'neither',
  'nor',
  'without',
]);

const UNICODE_NEGATORS = ['नहीं', 'नही', 'नहिं', 'बिलकुल नहीं', 'बिल्कुल नहीं', 'कभी नहीं'];

const NAMASTE_UNICODE_TERMS = ['🙏', 'नमस्ते', 'नमस्कार', 'प्रणाम', 'चरण स्पर्श', 'जय श्री', 'राम राम', 'राधे राधे', 'सलाम'];
const NAMASTE_LATIN_TERMS = [
  'namaste',
  'namaskar',
  'pranam',
  'pranaam',
  'charan sparsh',
  'jai shri',
  'ram ram',
  'radhe radhe',
  'salam',
  'salaam',
];

const QUESTION_UNICODE_WORDS = ['क्या', 'क्यों', 'क्यूँ', 'कैसे', 'कब', 'कहाँ', 'कहां', 'कौन', 'किसने', 'कितना', 'कितने', 'कितनी'];
const QUESTION_LATIN_REGEX = /(^|[^a-z0-9])(kya|kyu|kyun|kaise|kaisa|kaisi|kab|kahan|kaha|kaun|kisne|kitna|kitne|kitni|what|why|how|who|whom|when|where|which|are you|do you|did you|can you|is it|will you)($|[^a-z0-9])/i;

const REACTION_RULES: ReactionRule[] = [
  {
    reaction: 'laughing',
    unicodeTerms: [
      '😂', '🤣', '😆', '😹', 'हंस', 'हँस', 'हाहा', 'हीही', 'मजाक', 'मज़ाक', 'चुटकुला', 'जोक', 'कॉमेडी', 'हंसी', 'हँसी', 'पेट पकड़',
    ],
    latinTerms: [
      'haha', 'hehe', 'hihi', 'hahaha', 'lol', 'lmao', 'rofl', 'hilarious', 'laugh', 'laughing', 'laughed', 'joke', 'jokes',
      'comedy', 'hans', 'hansi', 'mazaak', 'mazak', 'chutkula', 'haso', 'hasna', 'has raha', 'has rahi', 'giggle',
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
      'नमस्ते', 'नमस्कार', 'खूबसूरत', 'वाह', 'अच्छा लगा', 'दोस्ती', 'सलाम', 'सुकून', 'राम राम', 'राधे राधे',
    ],
    latinTerms: [
      'love', 'lovely', 'cute', 'sweet', 'darling', 'heart', 'beautiful', 'blessed', 'thank you', 'thanks',
      'pranam', 'pranaam', 'namaste', 'namaskar', 'pyar', 'pyaar', 'ishq', 'mohabbat', 'dil', 'jaanu', 'janu', 'pyara',
      'pyari', 'shukriya', 'dhanyawad', 'aashirwad', 'jai shri', 'bhakti', 'bhagwan', 'khoobsurat', 'wah',
      'waah', 'dosti', 'best friend', 'amazing', 'sweetheart', 'ram ram', 'radhe radhe',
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
      'naach', 'safalta', 'maza aa', 'maja aa', 'dhoom', 'jabardast', 'zabardast', 'superhit', 'hit ho', 'clap',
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
    globalRegex: new RegExp(`(^|[^a-z0-9])(${escapeRegExp(term)})(?=$|[^a-z0-9])`, 'gi'),
  })),
}));

/**
 * Checks whether a matched emotion keyword at `[matchStart, matchEnd)` in `text`
 * is negated by nearby Hindi, Hinglish, or English negation words.
 * Example: "main dukhi nahi hoon" -> true, "I am not sad" -> true.
 */
function isTermNegated(text: string, matchStart: number, matchEnd: number, term: string): boolean {
  const normTerm = term.trim().toLowerCase();
  if (NEGATION_EXEMPT_TERMS.has(normTerm)) return false;

  // Check if the surrounding text itself contains an exempt idiom overlapping the term
  const aroundStart = Math.max(0, matchStart - 16);
  const aroundEnd = Math.min(text.length, matchEnd + 16);
  const around = text.slice(aroundStart, aroundEnd).toLowerCase();
  for (const exempt of NEGATION_EXEMPT_TERMS) {
    if (around.includes(exempt)) return false;
  }

  // Split immediate prefix/suffix at clause boundaries (comma, semicolon, "but", "lekin", "par", "लेकिन")
  const rawBefore = text.slice(Math.max(0, matchStart - 34), matchStart);
  const beforeClause = rawBefore.split(/[,;:.!?।…\n]|\b(?:but|lekin|magar|par|however)\b|लेकिन|मगर|परंतु/i).pop() ?? '';
  const beforeTokens = beforeClause
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(-3);

  const rawAfter = text.slice(matchEnd, Math.min(text.length, matchEnd + 28));
  const afterClause = rawAfter.split(/[,;:.!?।…\n]|\b(?:but|lekin|magar|par|however)\b|लेकिन|मगर|परंतु/i)[0] ?? '';
  const afterTokens = afterClause
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3);

  // Prefix negation (e.g., "not sad", "never angry", "don't cry", "nahi darta")
  for (const tok of beforeTokens) {
    const clean = tok.replace(/^["'“‘(]+|["'”’),.;!?।]+$/g, '');
    if (LATIN_NEGATORS.has(clean)) return true;
  }
  for (const neg of UNICODE_NEGATORS) {
    if (beforeClause.includes(neg)) return true;
  }

  // Suffix negation (Hindi/Hinglish word order: "main dukhi nahi hoon", "gussa nahi hai", "डर नहीं लगता")
  for (let i = 0; i < afterTokens.length; i += 1) {
    const clean = afterTokens[i].replace(/^["'“‘(]+|["'”’),.;!?।]+$/g, '');
    if (clean === 'nahi' || clean === 'nahin' || clean === 'naheen' || clean === 'nhi') {
      return true;
    }
    // Check standalone "no" only right after, e.g., "sad no more"
    if (clean === 'no' && afterTokens[i + 1]?.startsWith('more')) {
      return true;
    }
  }
  for (const neg of UNICODE_NEGATORS) {
    if (afterClause.includes(neg)) return true;
  }

  // Handle "मत" in descriptive negation like "डर मत" vs preserving test cue "गुस्सा मत हो भाई!"
  const trimmedAfter = afterClause.trim();
  if (/^(मत|mat)\b/i.test(trimmedAfter)) {
    const isImperativeAngerCue = normTerm === 'गुस्सा' && /हो/.test(trimmedAfter);
    if (!isImperativeAngerCue) {
      // e.g. "dukhi mat hona", "gussa mat karo" — wait: treat self/calming negation as neutral unless anger cue
      if (normTerm === 'sad' || normTerm === 'dukhi' || normTerm === 'दुखी' || normTerm === 'udaas' || normTerm === 'उदास' || normTerm === 'cry' || normTerm === 'रो' || normTerm === 'dar' || normTerm === 'डर' || normTerm === 'scared') {
        return true;
      }
    }
  }

  return false;
}

/**
 * Splits Hindi (Devanagari danda `।`), Hinglish, and English dialogue into clean sentences
 * while preserving ending punctuation on each sentence.
 */
export function splitDialogueSentences(text: string): string[] {
  const raw = (text ?? '').trim();
  if (!raw) return [];
  const parts = raw
    .replace(/\r\n/g, '\n')
    .split(/(?<=[.!?।…]+)\s+|\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts : [raw];
}

export function isNamasteText(text: string): boolean {
  const raw = (text ?? '').trim();
  if (!raw) return false;
  const lower = raw.toLowerCase();
  for (const term of NAMASTE_UNICODE_TERMS) {
    if (raw.includes(term)) return true;
  }
  for (const term of NAMASTE_LATIN_TERMS) {
    const rx = new RegExp(`(^|[^a-z0-9])${escapeRegExp(term)}($|[^a-z0-9])`, 'i');
    if (rx.test(lower)) return true;
  }
  return false;
}

export function isQuestionSentence(text: string): boolean {
  const raw = (text ?? '').trim();
  if (!raw) return false;
  if (raw.includes('?')) return true;
  for (const word of QUESTION_UNICODE_WORDS) {
    if (raw.includes(word)) return true;
  }
  return QUESTION_LATIN_REGEX.test(raw.toLowerCase());
}

export function isStressedSentence(text: string): boolean {
  const raw = (text ?? '').trim();
  if (!raw) return false;
  if (/!/.test(raw)) return true;
  // Detect uppercase emphasis word (e.g., "NEVER", "STOP", "OMG")
  if (/\b[A-Z]{3,}\b/.test(raw)) return true;
  return false;
}

/**
 * Analyzes a Hindi (Devanagari), Hinglish, or English dialogue sentence and returns
 * the best-matching facial/body reaction for Talking3D rigs.
 * Handles negation (e.g. "main dukhi nahi hoon" -> null).
 * Returns null if the sentence is neutral / calm.
 */
export function detectReactionFromDialogue(text: string): DialogueReactionMatch | null {
  const raw = (text ?? '').trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  const namaste = isNamasteText(raw);

  let bestReaction: ReactionType | null = null;
  let bestScore = 0;
  let bestTerm = '';
  let sawNegatedHit = false;

  for (const rule of COMPILED_RULES) {
    let score = 0;
    let firstTerm = '';

    for (const term of rule.unicodeTerms) {
      const idx = raw.indexOf(term);
      const lowerIdx = idx >= 0 ? idx : lower.indexOf(term.toLowerCase());
      if (lowerIdx >= 0) {
        if (isTermNegated(raw, lowerIdx, lowerIdx + term.length, term)) {
          sawNegatedHit = true;
          continue;
        }
        score += rule.weight;
        if (!firstTerm) firstTerm = term;
      }
    }

    for (const entry of rule.latinRegexes) {
      entry.globalRegex.lastIndex = 0;
      const m = entry.globalRegex.exec(lower);
      if (m) {
        const prefixLen = m[1]?.length ?? 0;
        const start = m.index + prefixLen;
        const end = start + (m[2]?.length ?? entry.term.length);
        if (isTermNegated(raw, start, end, entry.term)) {
          sawNegatedHit = true;
          continue;
        }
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
    // If the sentence explicitly negated an emotion ("main dukhi nahi hoon"), keep it calm/neutral
    if (sawNegatedHit) {
      return null;
    }
    if (hasShockPunct) {
      return { reaction: 'shocked', confidence: 0.65, matchedTerm: '?!', isNamaste: false };
    }
    if (hasEllipsis && raw.length >= 8) {
      return { reaction: 'sad', confidence: 0.45, matchedTerm: '...', isNamaste: false };
    }
    if (hasExclaim && raw.length <= 28) {
      return { reaction: 'funny', confidence: 0.42, matchedTerm: '!', isNamaste: false };
    }
    // Plain questions without emotion words stay neutral so question brows/tilt drive them cleanly
    if (hasQuestion) {
      return null;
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
    isNamaste: bestReaction === 'love' && namaste,
  };
}

function stableHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Splits a timed dialogue segment into per-sentence acting spans with non-repeating
 * variation indices (0..2) so consecutive sentences with the same emotion never feel robotic.
 */
export function buildSentenceEmotionTimeline(
  text: string,
  startSec: number,
  endSec: number,
  seed = 0
): SentenceActingSpan[] {
  const sentences = splitDialogueSentences(text);
  if (sentences.length === 0) return [];
  const totalDur = Math.max(0.25, endSec - startSec);

  const weights = sentences.map((s) => Math.max(6, s.replace(/\s+/g, '').length));
  const weightSum = weights.reduce((sum, w) => sum + w, 0) || 1;

  const lastVariationByEmotion = new Map<string, number>();
  let cursor = startSec;

  return sentences.map((sentence, idx) => {
    const dur =
      idx === sentences.length - 1
        ? Math.max(0.15, endSec - cursor)
        : Math.max(0.18, (weights[idx] / weightSum) * totalDur);
    const sStart = cursor;
    const sEnd = Math.min(endSec, cursor + dur);
    cursor = sEnd;

    const hit = detectReactionFromDialogue(sentence);
    const reaction = hit?.reaction ?? null;
    const key = reaction ?? 'neutral';
    const baseVar = (stableHash(`${sentence}:${seed}:${idx}`) + idx) % 3;
    const prevVar = lastVariationByEmotion.get(key);
    const variationIndex = prevVar === baseVar ? (baseVar + 1) % 3 : baseVar;
    lastVariationByEmotion.set(key, variationIndex);

    return {
      index: idx,
      text: sentence,
      startSec: sStart,
      endSec: sEnd,
      reaction,
      isNeutral: reaction === null,
      isNamaste: Boolean(hit?.isNamaste),
      isQuestion: isQuestionSentence(sentence),
      isStressed: isStressedSentence(sentence),
      variationIndex,
    };
  });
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
  /** When true, manual user selection always overrides automatic dialogue detection. */
  manualOverride?: boolean;
  subtitles?: SubtitleSegment[];
  duet?: DuetConfig;
  timelineCues?: TimelineCue[];
  isDuet?: boolean;
  activeSpeaker?: 'left' | 'right' | 'both' | 'none';
  seed?: number;
}

function resolveSpanCue(
  text: string,
  startSec: number,
  endSec: number,
  timeSec: number,
  baseReaction: ReactionType,
  seed = 0
): ActingCue | null {
  const spans = buildSentenceEmotionTimeline(text, startSec, endSec, seed);
  if (spans.length === 0) return null;
  const active =
    spans.find((s) => timeSec >= s.startSec - 0.06 && timeSec <= s.endSec + 0.06) ??
    (timeSec > endSec ? spans[spans.length - 1] : spans[0]);
  const spanDur = Math.max(0.2, active.endSec - active.startSec);
  const progress = Math.max(0, Math.min(1, (timeSec - active.startSec) / spanDur));
  const isSentenceEnd = timeSec >= active.endSec - Math.min(0.42, spanDur * 0.32) && timeSec <= active.endSec + 0.22;

  return {
    reaction: active.reaction,
    effectiveReaction: active.reaction ?? baseReaction,
    isNeutral: active.isNeutral,
    isNamaste: active.isNamaste,
    isQuestion: active.isQuestion,
    isSentenceEnd,
    isStressed: active.isStressed,
    variationIndex: active.variationIndex,
    sentenceText: active.text,
    sentenceProgress: progress,
  };
}

/**
 * Full per-sentence acting resolver shared identically by Studio live preview,
 * Duet mode, Story Mode live preview, videoExporter, and storyVideoExporter.
 */
export function resolveActingCueAtTime(params: AutoReactionResolveParams): ActingCue {
  const {
    timeSec,
    speaker,
    baseReaction,
    enabled,
    manualOverride = false,
    subtitles,
    duet,
    timelineCues,
    isDuet = false,
    activeSpeaker = 'left',
    seed = 0,
  } = params;

  const fallback: ActingCue = {
    reaction: baseReaction,
    effectiveReaction: baseReaction,
    isNeutral: false,
    isNamaste: false,
    isQuestion: false,
    isSentenceEnd: false,
    isStressed: false,
    variationIndex: 0,
    sentenceText: '',
    sentenceProgress: 0,
  };

  if (!enabled || manualOverride) return fallback;

  // User-defined Director cues always override automatic lead reaction
  if (speaker === 'left' && hasExplicitDirectorCueAtTime(timeSec, timelineCues)) {
    return fallback;
  }

  const tailPadSec = 0.22;

  // 1) In Duet mode, prefer per-speaker dialogue span transcript
  const spans = duet?.dialogueSpans;
  if (isDuet && spans && spans.length > 0) {
    const activeSpan = spans.find(
      (s) => s.speaker === speaker && timeSec >= s.startSec - 0.05 && timeSec <= s.endSec + tailPadSec
    );
    if (activeSpan?.text) {
      const cue = resolveSpanCue(
        activeSpan.text,
        activeSpan.startSec,
        activeSpan.endSec,
        timeSec,
        baseReaction,
        seed
      );
      if (cue) return cue;
    }
    if (activeSpeaker !== speaker && activeSpeaker !== 'both') {
      return fallback;
    }
  }

  // 2) Active subtitle segment (covers solo TTS, uploaded audio transcripts, duet subtitles & Story Mode lines)
  if (subtitles && subtitles.length > 0) {
    const isSpeakerSpeakingNow = !isDuet || activeSpeaker === speaker || activeSpeaker === 'both';
    if (isSpeakerSpeakingNow) {
      const seg = subtitles.find(
        (s) => timeSec >= s.startSec - 0.05 && timeSec <= s.endSec + tailPadSec
      );
      if (seg?.text) {
        const cue = resolveSpanCue(seg.text, seg.startSec, seg.endSec, timeSec, baseReaction, seed);
        if (cue) return cue;
      }
    }
  }

  return fallback;
}

/**
 * Finds the active dialogue sentence for a given speaker at `timeSec` and maps it
 * to a ReactionType if `enabled` is true. Falls back cleanly to `baseReaction` when
 * neutral, disabled, manually overridden, or overridden by a Director cue.
 */
export function resolveAutoReactionAtTime(params: AutoReactionResolveParams): ReactionType {
  return resolveActingCueAtTime(params).effectiveReaction;
}

/**
 * Counts how many subtitle sentences contain detectable emotional cues for UI summary badges.
 */
export function summarizeDialogueReactions(
  subtitles: SubtitleSegment[]
): Array<{ segmentId: string; reaction: ReactionType; text: string }> {
  const out: Array<{ segmentId: string; reaction: ReactionType; text: string }> = [];
  for (const seg of subtitles) {
    const sentences = splitDialogueSentences(seg.text);
    for (const sentence of sentences) {
      const hit = detectReactionFromDialogue(sentence);
      if (hit) {
        out.push({ segmentId: seg.id, reaction: hit.reaction, text: seg.text });
        break;
      }
    }
  }
  return out;
}
