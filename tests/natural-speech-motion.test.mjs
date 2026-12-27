import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSpeechMotionTracker,
  resolveEffectiveSpeechMotionScale,
  updateNaturalSpeechMotion,
} from '../src/engine/naturalSpeechMotion.ts';

function stepMany(tracker, frames, makeInput) {
  let out = null;
  const dt = 1 / 60;
  for (let i = 0; i < frames; i += 1) {
    out = updateNaturalSpeechMotion(tracker, { ...makeInput(i * dt, i), dt });
  }
  return out;
}

test('off intensity returns exact zero offsets across speaking frames', () => {
  const tracker = createSpeechMotionTracker(0);
  const out = stepMany(tracker, 30, (t) => ({
    timeSec: t,
    isSpeaking: true,
    energy: 0.9,
    onsetStrength: 0.8,
    intensity: 'off',
    personality: 'lively',
    reaction: 'laughing',
  }));
  assert.equal(out.scale, 0);
  assert.equal(out.browLift, 0);
  assert.equal(out.headPitch, 0);
  assert.equal(out.bodyLeanX, 0);
  assert.equal(out.leftShoulderAddX, 0);
  assert.equal(out.rightShoulderAddX, 0);
  assert.equal(out.rightWristAddX, 0);
});

test('auto intensity produces natural face, head, body, and hand motion while speaking and relaxes on silence', () => {
  const tracker = createSpeechMotionTracker(0);
  const active = stepMany(tracker, 45, (t) => ({
    timeSec: t,
    isSpeaking: true,
    energy: 0.72,
    onsetStrength: 0.35,
    intensity: 'auto',
    personality: 'graceful',
    reaction: 'love',
  }));

  assert.ok(active.speakPresence > 0.9, `expected high speakPresence, got ${active.speakPresence}`);
  assert.ok(active.browLift > 0.005, 'expected brow lift while speaking');
  assert.ok(active.eyeWiden > 0.01, 'expected subtle eye widen on accents');
  assert.ok(Math.abs(active.bodyLeanX) > 0.01, 'expected forward lean while speaking');
  assert.ok(
    Math.abs(active.rightShoulderAddX) > 0.05 || Math.abs(active.leftShoulderAddX) > 0.05,
    'expected active conversational arm gestures'
  );
  assert.ok(
    Math.abs(active.rightElbowAddX) > 0.04 || Math.abs(active.leftElbowAddX) > 0.04,
    'expected elbow follow-through'
  );

  // Relax after 2.8 seconds of silence
  const quiet = stepMany(tracker, 168, (t) => ({
    timeSec: 0.75 + t,
    isSpeaking: false,
    energy: 0,
    onsetStrength: 0,
    intensity: 'auto',
    personality: 'graceful',
    reaction: 'love',
  }));

  assert.ok(quiet.speakPresence < 0.05, `expected relaxed speakPresence, got ${quiet.speakPresence}`);
  assert.ok(Math.abs(quiet.rightShoulderAddX) < 0.02, `expected right arm to relax in silence, got ${quiet.rightShoulderAddX}`);
  assert.ok(Math.abs(quiet.leftShoulderAddX) < 0.02, `expected left arm to relax in silence, got ${quiet.leftShoulderAddX}`);
});

test('gesture mode rotates across phrase pauses and long continuous speech', () => {
  const tracker = createSpeechMotionTracker(0);
  const seen = new Set();

  // First phrase (1.2s speaking)
  let out = stepMany(tracker, 72, (t) => ({
    timeSec: t,
    isSpeaking: true,
    energy: 0.65,
    onsetStrength: 0.1,
    intensity: 'auto',
    personality: 'lively',
  }));
  seen.add(out.gestureMode);

  // Natural pause (> 0.22s)
  stepMany(tracker, 30, (t) => ({
    timeSec: 1.2 + t,
    isSpeaking: false,
    energy: 0,
    onsetStrength: 0,
    intensity: 'auto',
    personality: 'lively',
  }));

  // Second phrase
  out = stepMany(tracker, 60, (t) => ({
    timeSec: 1.7 + t,
    isSpeaking: true,
    energy: 0.7,
    onsetStrength: 0.2,
    intensity: 'auto',
    personality: 'lively',
  }));
  seen.add(out.gestureMode);

  // Long sentence (~5s) should automatically advance again
  out = stepMany(tracker, 300, (t) => ({
    timeSec: 2.7 + t,
    isSpeaking: true,
    energy: 0.7,
    onsetStrength: 0.15,
    intensity: 'auto',
    personality: 'lively',
  }));
  seen.add(out.gestureMode);

  assert.ok(seen.size >= 3, `expected at least 3 varied gesture modes, got ${[...seen].join(', ')}`);
});

test('beatAccent spikes on word onset and drives stronger brow lift', () => {
  const quietTracker = createSpeechMotionTracker(1);
  const beatTracker = createSpeechMotionTracker(1);

  const steady = stepMany(quietTracker, 30, (t) => ({
    timeSec: t,
    isSpeaking: true,
    energy: 0.4,
    onsetStrength: 0,
    intensity: 'auto',
    personality: 'calm',
  }));

  const spiked = stepMany(beatTracker, 30, (t, i) => ({
    timeSec: t,
    isSpeaking: true,
    energy: 0.4,
    onsetStrength: i >= 27 ? 0.9 : 0,
    intensity: 'auto',
    personality: 'calm',
  }));

  assert.ok(spiked.beatAccent > steady.beatAccent + 0.3, 'expected onset to spike beatAccent');
  assert.ok(spiked.browLift > steady.browLift, 'expected onset accent to lift eyebrows');
});

test('Motion Mimic customPoseOverride suppresses head/body/arm procedural overrides', () => {
  const tracker = createSpeechMotionTracker(0);
  const out = stepMany(tracker, 40, (t) => ({
    timeSec: t,
    isSpeaking: true,
    energy: 0.85,
    onsetStrength: 0.5,
    intensity: 'expressive',
    personality: 'lively',
    hasCustomMotion: true,
  }));

  assert.equal(out.headPitch, 0);
  assert.equal(out.headYaw, 0);
  assert.equal(out.headRoll, 0);
  assert.equal(out.bodyLeanX, 0);
  assert.equal(out.bodySwayZ, 0);
  assert.equal(out.bodyTwistY, 0);
  assert.equal(out.armScale, 0);
  assert.equal(out.leftShoulderAddX, 0);
  assert.equal(out.rightShoulderAddX, 0);
  assert.ok(out.browLift > 0, 'face brow expression should remain active during Motion Mimic');
});

test('busy dance action scales down procedural arm motion and held prop dampens prop arm', () => {
  const standTracker = createSpeechMotionTracker(0);
  const danceTracker = createSpeechMotionTracker(0);

  const stand = stepMany(standTracker, 40, (t) => ({
    timeSec: t,
    isSpeaking: true,
    energy: 0.7,
    onsetStrength: 0.3,
    action: 'stand',
    intensity: 'auto',
    personality: 'lively',
  }));

  const dance = stepMany(danceTracker, 40, (t) => ({
    timeSec: t,
    isSpeaking: true,
    energy: 0.7,
    onsetStrength: 0.3,
    action: 'dance',
    intensity: 'auto',
    personality: 'lively',
  }));

  assert.ok(dance.armScale < stand.armScale * 0.25, 'dance action should suppress conflicting arm gestures');

  // Compare right arm when right hand holds a prop (e.g., Bansuri / Trishul / Gada)
  const freeTracker = createSpeechMotionTracker(0);
  const propTracker = createSpeechMotionTracker(0);
  const free = stepMany(freeTracker, 40, (t) => ({
    timeSec: t,
    isSpeaking: true,
    energy: 0.7,
    onsetStrength: 0.2,
    intensity: 'auto',
    personality: 'divine',
    hasRightProp: false,
  }));
  const prop = stepMany(propTracker, 40, (t) => ({
    timeSec: t,
    isSpeaking: true,
    energy: 0.7,
    onsetStrength: 0.2,
    intensity: 'auto',
    personality: 'divine',
    hasRightProp: true,
  }));

  assert.ok(
    Math.abs(prop.rightShoulderAddX) < Math.abs(free.rightShoulderAddX) * 0.45,
    'prop-holding right arm should stay steadied'
  );
  assert.equal(prop.leftShoulderAddX, free.leftShoulderAddX, 'free left arm stays fully expressive');
});

test('all personalities and intensities produce bounded finite values', () => {
  const personalities = ['graceful', 'divine', 'lively', 'calm', 'animal'];
  const intensities = ['auto', 'normal', 'expressive', 'off'];
  for (const personality of personalities) {
    for (const intensity of intensities) {
      const s = resolveEffectiveSpeechMotionScale(intensity, personality, 'laughing');
      assert.ok(Number.isFinite(s) && s >= 0 && s <= 1.5);
      const tracker = createSpeechMotionTracker(2);
      const out = stepMany(tracker, 30, (t) => ({
        timeSec: t,
        isSpeaking: true,
        energy: 0.8,
        onsetStrength: 0.4,
        intensity,
        personality,
        reaction: 'laughing',
      }));
      for (const [k, v] of Object.entries(out)) {
        if (typeof v === 'number') {
          assert.ok(Number.isFinite(v), `non-finite ${k} for ${personality}/${intensity}`);
        }
      }
    }
  }
  assert.ok(
    resolveEffectiveSpeechMotionScale('auto', 'lively', 'laughing') >
      resolveEffectiveSpeechMotionScale('auto', 'divine', 'sleepy'),
    'auto scale should be livelier for laughing lively character than sleepy divine character'
  );
});

test('natural talking leg and foot motion is grounded, alternates by phrase, and respects off/actions/Motion Mimic', () => {
  // Off returns exact zero leg/foot offsets
  const offTracker = createSpeechMotionTracker(0);
  const off = stepMany(offTracker, 30, (t) => ({
    timeSec: t,
    isSpeaking: true,
    energy: 0.9,
    onsetStrength: 0.8,
    intensity: 'off',
    personality: 'lively',
    action: 'stand',
  }));
  assert.equal(off.legScale, 0);
  assert.equal(off.leftHipAddX, 0);
  assert.equal(off.rightHipAddX, 0);
  assert.equal(off.leftKneeAddX, 0);
  assert.equal(off.rightKneeAddX, 0);
  assert.equal(off.leftHipAddZ, 0);
  assert.equal(off.rightHipAddZ, 0);
  assert.equal(off.leftFootAddX, 0);
  assert.equal(off.rightFootAddX, 0);

  // Standing + speaking produces positive knee bends, active leg/foot taps, and alternates side across phrases
  const standTracker = createSpeechMotionTracker(0);
  const phrase1 = stepMany(standTracker, 60, (t, i) => ({
    timeSec: t,
    isSpeaking: true,
    energy: 0.75,
    onsetStrength: i % 15 === 0 ? 0.75 : 0.1,
    intensity: 'auto',
    personality: 'lively',
    action: 'stand',
  }));
  assert.ok(phrase1.legScale > 0.5, `expected active legScale, got ${phrase1.legScale}`);
  assert.ok(phrase1.leftKneeAddX >= 0 && phrase1.rightKneeAddX >= 0, 'knees must only bend backward (>= 0)');
  assert.ok(
    phrase1.leftKneeAddX > 0.02 || phrase1.rightKneeAddX > 0.02,
    'expected natural knee flex while speaking'
  );
  assert.ok(
    Math.abs(phrase1.leftFootAddX) > 0.005 || Math.abs(phrase1.rightFootAddX) > 0.005,
    'expected natural foot tap/flex while speaking'
  );
  const firstDiff = phrase1.leftKneeAddX - phrase1.rightKneeAddX;

  // Natural pause then phrase 2 should shift primary tapping leg
  stepMany(standTracker, 25, (t) => ({
    timeSec: 1.0 + t,
    isSpeaking: false,
    energy: 0,
    onsetStrength: 0,
    intensity: 'auto',
    personality: 'lively',
    action: 'stand',
  }));
  const phrase2 = stepMany(standTracker, 60, (t, i) => ({
    timeSec: 1.42 + t,
    isSpeaking: true,
    energy: 0.75,
    onsetStrength: i % 15 === 0 ? 0.75 : 0.1,
    intensity: 'auto',
    personality: 'lively',
    action: 'stand',
  }));
  const secondDiff = phrase2.leftKneeAddX - phrase2.rightKneeAddX;
  assert.ok(
    firstDiff * secondDiff <= 0 || Math.abs(secondDiff - firstDiff) > 0.015,
    'expected alternating tapping leg across phrases'
  );

  // Relax on silence
  const quiet = stepMany(standTracker, 170, (t) => ({
    timeSec: 2.5 + t,
    isSpeaking: false,
    energy: 0,
    onsetStrength: 0,
    intensity: 'auto',
    personality: 'lively',
    action: 'stand',
  }));
  assert.ok(Math.abs(quiet.leftKneeAddX) < 0.01 && Math.abs(quiet.rightKneeAddX) < 0.01, 'knees should relax in silence');
  assert.ok(Math.abs(quiet.leftHipAddX) < 0.01 && Math.abs(quiet.rightHipAddX) < 0.01, 'hips should relax in silence');

  // Wave keeps standing leg movement active
  const wave = stepMany(createSpeechMotionTracker(0), 40, (t) => ({
    timeSec: t,
    isSpeaking: true,
    energy: 0.7,
    onsetStrength: 0.3,
    intensity: 'auto',
    personality: 'graceful',
    action: 'wave',
  }));
  assert.ok(wave.legScale > 0.5, 'wave should keep natural standing leg motion');

  // Busy actions and Motion Mimic strictly suppress leg offsets to zero (no bleed even mid-speech)
  for (const action of ['walk', 'dance', 'drive']) {
    const busyTracker = createSpeechMotionTracker(0);
    stepMany(busyTracker, 30, (t) => ({
      timeSec: t,
      isSpeaking: true,
      energy: 0.8,
      onsetStrength: 0.5,
      intensity: 'expressive',
      personality: 'lively',
      action: 'stand',
    }));
    const busy = updateNaturalSpeechMotion(busyTracker, {
      timeSec: 0.6,
      dt: 1 / 60,
      isSpeaking: true,
      energy: 0.8,
      onsetStrength: 0.5,
      intensity: 'expressive',
      personality: 'lively',
      action,
    });
    assert.equal(busy.legScale, 0, `${action} must zero legScale`);
    assert.equal(busy.leftHipAddX, 0, `${action} must zero leftHipAddX`);
    assert.equal(busy.rightHipAddX, 0, `${action} must zero rightHipAddX`);
    assert.equal(busy.leftKneeAddX, 0, `${action} must zero leftKneeAddX`);
    assert.equal(busy.rightKneeAddX, 0, `${action} must zero rightKneeAddX`);
    assert.equal(busy.leftHipAddZ, 0, `${action} must zero leftHipAddZ`);
    assert.equal(busy.leftFootAddX, 0, `${action} must zero leftFootAddX`);
  }

  const mimic = stepMany(createSpeechMotionTracker(0), 40, (t) => ({
    timeSec: t,
    isSpeaking: true,
    energy: 0.8,
    onsetStrength: 0.5,
    intensity: 'expressive',
    personality: 'lively',
    hasCustomMotion: true,
  }));
  assert.equal(mimic.legScale, 0);
  assert.equal(mimic.leftHipAddX, 0);
  assert.equal(mimic.rightKneeAddX, 0);

  // Seated action scales down gently and disables hip lateral sway
  const seated = stepMany(createSpeechMotionTracker(0), 40, (t) => ({
    timeSec: t,
    isSpeaking: true,
    energy: 0.75,
    onsetStrength: 0.4,
    intensity: 'auto',
    personality: 'lively',
    action: 'sit',
  }));
  assert.ok(seated.legScale > 0 && seated.legScale < phrase1.legScale * 0.5, 'sit should use gentle reduced foot-tap scale');
  assert.equal(seated.leftHipAddZ, 0, 'sit must disable lateral hip Z shift');
  assert.equal(seated.rightHipAddZ, 0, 'sit must disable lateral hip Z shift');
});

import { computeNextBlinkIntervalSec } from '../src/engine/naturalSpeechMotion.ts';

test('deterministic blinking stays strictly within 2-6 seconds and matches across trackers', () => {
  for (let s = 0; s < 50; s += 1) {
    const interval = computeNextBlinkIntervalSec(s * 3.7);
    assert.ok(interval >= 2.0 && interval <= 6.0, `blink interval ${interval} out of [2, 6]`);
  }

  // Two trackers with identical seed and inputs produce identical blinkAmount (preview/export parity)
  const a = createSpeechMotionTracker(7);
  const b = createSpeechMotionTracker(7);
  let sawBlink = false;
  for (let i = 0; i < 60 * 10; i += 1) {
    const t = i / 60;
    const outA = updateNaturalSpeechMotion(a, {
      timeSec: t,
      dt: 1 / 60,
      isSpeaking: true,
      energy: 0.4,
      onsetStrength: 0.1,
      reaction: 'love',
      seedOffset: 7.0,
    });
    const outB = updateNaturalSpeechMotion(b, {
      timeSec: t,
      dt: 1 / 60,
      isSpeaking: true,
      energy: 0.4,
      onsetStrength: 0.1,
      reaction: 'love',
      seedOffset: 7.0,
    });
    assert.equal(outA.blinkAmount, outB.blinkAmount);
    if (outA.blinkAmount > 0.5) sawBlink = true;
  }
  assert.ok(sawBlink, 'expected at least one blink within 10 seconds');
});

test('all emotions drive distinct coordinated acting with 3 variations, sleepy droop/yawn, question brows, and animal zero-arm safety', () => {
  const sample = (reaction, extra = {}) =>
    stepMany(createSpeechMotionTracker(2), 36, (t) => ({
      timeSec: t,
      isSpeaking: true,
      energy: 0.65,
      onsetStrength: 0.15,
      reaction,
      intensity: 'auto',
      personality: 'lively',
      ...extra,
    }));

  const sad = sample('sad', { variationIndex: 1 });
  const angry = sample('angry', { variationIndex: 0 });
  const shocked = sample('shocked', { variationIndex: 0 });
  const scared = sample('scared', { variationIndex: 1 });
  const party = sample('party', { variationIndex: 0 });
  const sleepy = sample('sleepy', { variationIndex: 0 });
  const namaste = sample('love', { isNamaste: true, variationIndex: 2 });
  const laughing = sample('laughing', { variationIndex: 0 });

  assert.ok(sad.headPitch > 0.05, 'sad should lower head');
  assert.ok(sad.eyeDroop > 0.1, 'sad should gently droop eyelids');
  assert.ok(angry.bodyLeanX > 0.04, 'angry should lean forward');
  assert.ok(shocked.bodyLeanX < 0, 'shocked should recoil back');
  assert.ok(shocked.eyeWiden > 0.15, 'shocked should widen eyes');
  assert.ok(scared.bodyLeanX < 0, 'scared should step/lean back');
  assert.ok(party.bodyBounceY > 0.005, 'party should bounce');
  assert.ok(sleepy.eyeDroop > 0.3, 'sleepy should droop eyelids');
  assert.ok(namaste.isNamaste, 'namaste flag should propagate for folded hands');
  assert.ok(laughing.smileBoost > 0.1, 'laughing should boost smile');

  // Variations produce visibly different poses
  const sadVar0 = sample('sad', { variationIndex: 0 });
  assert.ok(
    Math.abs(sad.rightShoulderAddX - sadVar0.rightShoulderAddX) > 0.05,
    'sad eye-wipe variation should differ from slump variation'
  );

  // Question raises brows vs neutral plain line
  const plain = sample('love', { isNeutral: true, isQuestion: false });
  const question = sample('love', { isNeutral: true, isQuestion: true });
  assert.ok(question.browLift > plain.browLift, 'question should raise brows');

  // Animal / handless models use head and body movement only (zero arm offsets)
  const animal = sample('angry', { isAnimal: true, hasArms: false });
  assert.equal(animal.armScale, 0);
  assert.equal(animal.leftShoulderAddX, 0);
  assert.equal(animal.rightShoulderAddX, 0);
  assert.equal(animal.rightElbowAddX, 0);
  assert.ok(Math.abs(animal.bodyLeanX) > 0.02, 'animal should still express via body motion');
});

