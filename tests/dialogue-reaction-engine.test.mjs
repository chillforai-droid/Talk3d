import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectReactionFromDialogue,
  resolveAutoReactionAtTime,
  summarizeDialogueReactions,
} from '../src/engine/dialogueReactionEngine.ts';

test('detects all 10 reactions across Hindi, Hinglish, English, emojis & punctuation', () => {
  assert.equal(detectReactionFromDialogue('हाहा बहुत मज़ाक किया भाई 😂')?.reaction, 'laughing');
  assert.equal(detectReactionFromDialogue('I cannot stop crying, tears everywhere 😭')?.reaction, 'crying');
  assert.equal(detectReactionFromDialogue('आज बहुत उदास हूँ, दिल टूट गया')?.reaction, 'sad');
  assert.equal(detectReactionFromDialogue('चुप रहो! मुझे बहुत गुस्सा आ रहा है')?.reaction, 'angry');
  assert.equal(detectReactionFromDialogue('अरे बाप रे! ये कैसे हो गया?!')?.reaction, 'shocked');
  assert.equal(detectReactionFromDialogue('बचाओ भाई वहाँ भूत है, बहुत डर लग रहा है')?.reaction, 'scared');
  assert.equal(detectReactionFromDialogue('जय श्री राम, आप सब को बहुत प्यार 🙏')?.reaction, 'love');
  assert.equal(detectReactionFromDialogue('बधाई हो! आज हम जीत गए, चलो पार्टी करते हैं 🎉')?.reaction, 'party');
  assert.equal(detectReactionFromDialogue('बहुत थक गया हूँ, नींद आ रही है 😴')?.reaction, 'sleepy');
  assert.equal(detectReactionFromDialogue('Arre yaar mast jugaad lagaya hai')?.reaction, 'funny');

  // Neutral plain sentence returns null so manual reaction stays untouched
  assert.equal(detectReactionFromDialogue('यह एक सामान्य जानकारी है।'), null);
  assert.equal(detectReactionFromDialogue(''), null);
});

test('word boundary prevents false substring positives in English/Hinglish', () => {
  assert.equal(detectReactionFromDialogue('This is a simple box.'), null);
  assert.equal(detectReactionFromDialogue('We went to the market today.'), null);
});

test('resolveAutoReactionAtTime handles solo subtitles, duet spans, off toggle, and Director cue precedence', () => {
  const subtitles = [
    { id: 's1', startSec: 0, endSec: 2, text: 'हाहा ये कितना फनी था 😂' },
    { id: 's2', startSec: 2.5, endSec: 4.5, text: 'रुको! ये क्या हो गया?!' },
    { id: 's3', startSec: 5, endSec: 7, text: 'सब कुछ ठीक चल रहा है' },
  ];

  assert.equal(
    resolveAutoReactionAtTime({
      timeSec: 1.0,
      speaker: 'left',
      baseReaction: 'funny',
      enabled: true,
      subtitles,
    }),
    'laughing'
  );

  assert.equal(
    resolveAutoReactionAtTime({
      timeSec: 3.1,
      speaker: 'left',
      baseReaction: 'funny',
      enabled: true,
      subtitles,
    }),
    'shocked'
  );

  // Neutral segment falls back cleanly to baseReaction
  assert.equal(
    resolveAutoReactionAtTime({
      timeSec: 6.0,
      speaker: 'left',
      baseReaction: 'love',
      enabled: true,
      subtitles,
    }),
    'love'
  );

  // Disabled toggle always returns baseReaction
  assert.equal(
    resolveAutoReactionAtTime({
      timeSec: 1.0,
      speaker: 'left',
      baseReaction: 'sad',
      enabled: false,
      subtitles,
    }),
    'sad'
  );

  // Explicit Director Timeline Cue overrides automatic dialogue reaction
  assert.equal(
    resolveAutoReactionAtTime({
      timeSec: 1.0,
      speaker: 'left',
      baseReaction: 'angry',
      enabled: true,
      subtitles,
      timelineCues: [{ id: 'c1', timeSec: 0.5, action: 'stand', reaction: 'angry', cameraShot: 'close' }],
    }),
    'angry'
  );

  // Duet spans give each speaker their own dialogue reaction independently
  const duet = {
    enabled: true,
    partnerId: 'bakra-bhai',
    partnerAction: 'stand',
    partnerReaction: 'funny',
    partnerProp: 'none',
    dialogueSpans: [
      { id: 'd1', speaker: 'left', startSec: 0, endSec: 2, text: 'गुस्सा मत हो भाई!' },
      { id: 'd2', speaker: 'right', startSec: 2.3, endSec: 4.5, text: 'बधाई हो दोस्त! पार्टी!' },
    ],
  };

  assert.equal(
    resolveAutoReactionAtTime({
      timeSec: 0.8,
      speaker: 'left',
      baseReaction: 'funny',
      enabled: true,
      duet,
      isDuet: true,
      activeSpeaker: 'left',
    }),
    'angry'
  );
  assert.equal(
    resolveAutoReactionAtTime({
      timeSec: 0.8,
      speaker: 'right',
      baseReaction: 'funny',
      enabled: true,
      duet,
      isDuet: true,
      activeSpeaker: 'left',
    }),
    'funny'
  );
  assert.equal(
    resolveAutoReactionAtTime({
      timeSec: 3.0,
      speaker: 'right',
      baseReaction: 'funny',
      enabled: true,
      duet,
      isDuet: true,
      activeSpeaker: 'right',
    }),
    'party'
  );

  const summary = summarizeDialogueReactions(subtitles);
  assert.equal(summary.length, 2);
});

import {
  buildSentenceEmotionTimeline,
  resolveActingCueAtTime,
  splitDialogueSentences,
} from '../src/engine/dialogueReactionEngine.ts';

test('handles Hindi, Hinglish, and English negation so negated emotions stay neutral', () => {
  assert.equal(detectReactionFromDialogue('main dukhi nahi hoon'), null);
  assert.equal(detectReactionFromDialogue('I am not sad today.'), null);
  assert.equal(detectReactionFromDialogue('मैं दुखी नहीं हूँ।'), null);
  assert.equal(detectReactionFromDialogue('main gussa nahi hu'), null);
  assert.equal(detectReactionFromDialogue('मुझे डर नहीं लगता।'), null);
  assert.equal(detectReactionFromDialogue("Don't be scared"), null);
  // Exempt idioms with "nahi" / "no" still trigger shocked properly
  assert.equal(detectReactionFromDialogue('मुझे यकीन नहीं हो रहा!')?.reaction, 'shocked');
  assert.equal(detectReactionFromDialogue('No way this happened!')?.reaction, 'shocked');
});

test('splits multi-sentence Hindi/Hinglish/English scripts and tracks per-sentence acting cues', () => {
  const script = 'नमस्ते दोस्त! क्या तुम ठीक हो? मैं दुखी नहीं हूँ। आज पार्टी करते हैं!';
  const sentences = splitDialogueSentences(script);
  assert.equal(sentences.length, 4);

  const timeline = buildSentenceEmotionTimeline(script, 0, 8, 1);
  assert.equal(timeline.length, 4);
  assert.equal(timeline[0].reaction, 'love');
  assert.equal(timeline[0].isNamaste, true);
  assert.equal(timeline[1].isQuestion, true);
  assert.equal(timeline[1].isNeutral, true);
  assert.equal(timeline[2].isNeutral, true); // negated "दुखी नहीं"
  assert.equal(timeline[3].reaction, 'party');
  assert.equal(timeline[3].isStressed, true);

  // Consecutive same-emotion sentences rotate variation index without repeating
  const repeated = buildSentenceEmotionTimeline('हाहा बहुत मज़ा आया। हाहा फिर से जोक सुनाओ। हाहा पेट दुख गया।', 0, 6, 3);
  assert.notEqual(repeated[0].variationIndex, repeated[1].variationIndex);
  assert.notEqual(repeated[1].variationIndex, repeated[2].variationIndex);

  // Sentence-end nod activates near end of active sentence
  const subs = [{ id: 'multi', startSec: 0, endSec: 8, text: script }];
  const endCue = resolveActingCueAtTime({
    timeSec: timeline[0].endSec - 0.1,
    speaker: 'left',
    baseReaction: 'funny',
    enabled: true,
    subtitles: subs,
    seed: 1,
  });
  assert.equal(endCue.isSentenceEnd, true);
  assert.equal(endCue.isNamaste, true);

  // Manual override always beats auto dialogue detection
  const overridden = resolveActingCueAtTime({
    timeSec: timeline[3].startSec + 0.2,
    speaker: 'left',
    baseReaction: 'sad',
    enabled: true,
    manualOverride: true,
    subtitles: subs,
    seed: 1,
  });
  assert.equal(overridden.effectiveReaction, 'sad');
  assert.equal(overridden.isNeutral, false);
});

