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
