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
