import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyMotionPresetKeyframes,
  clearTargetKeyframes,
  getSceneActorsList,
  getStorySceneDurationSec,
  removeStoryKeyframe,
  resolveDialogueSpeakerId,
  resolveStorySceneFrame,
  upsertStoryKeyframe,
} from '../src/engine/storyKeyframeEngine.ts';

function makeSampleScene() {
  return {
    id: 'sc1',
    title: 'Village Walk',
    backgroundId: 'village-chabutra',
    cameraShot: 'medium',
    transition: 'cut',
    musicMood: 'none',
    leadCharacterId: 'veer-hero',
    leadProp: 'none',
    leadAction: 'stand',
    leadReaction: 'funny',
    leadPlacement: { x: -0.6, y: 0, z: 0, rotY: 0, scale: 1 },
    partnerEnabled: true,
    partnerCharacterId: 'motu-mendhak',
    partnerProp: 'none',
    partnerAction: 'stand',
    partnerReaction: 'laughing',
    partnerPlacement: { x: 0.6, y: 0, z: 0, rotY: 0, scale: 1 },
    extraActors: [
      {
        id: 'extra-1',
        label: 'Model 3',
        characterId: 'bakra-bhai',
        prop: 'none',
        action: 'wave',
        reaction: 'funny',
        placement: { x: 1.5, y: 0, z: -0.6, rotY: -0.2, scale: 0.95 },
      },
    ],
    objects: [
      { id: 'car-1', type: 'car', x: -2.0, z: -1.0, rotationY: Math.PI / 2, scale: 1 },
    ],
    dialogues: [
      {
        id: 'd1',
        speaker: 'left',
        speakerId: 'extra-1',
        text: 'अरे भाई रुको!',
        voiceId: 'hi-IN-MadhurNeural',
        audioSource: 'tts',
        durationSec: 2.5,
        reaction: 'shocked',
        action: 'wave',
        voiceEffect: 'original',
      },
    ],
    keyframes: [],
  };
}

test('upsert, update, remove, and clear Story Mode keyframes cleanly', () => {
  let kfs = upsertStoryKeyframe([], {
    targetType: 'actor',
    targetId: 'lead',
    timeSec: 0,
    easing: 'linear',
    x: -2,
    y: 0,
    z: 0,
    rotY: Math.PI / 2,
    scale: 1,
    action: 'walk',
    reaction: 'funny',
  });
  kfs = upsertStoryKeyframe(kfs, {
    targetType: 'actor',
    targetId: 'lead',
    timeSec: 2,
    easing: 'hold',
    x: 2,
    y: 0,
    z: 0,
    rotY: 0,
    scale: 1,
    action: 'wave',
    reaction: 'love',
  });
  assert.equal(kfs.length, 2);

  // Upsert at same snapped time updates instead of duplicating
  kfs = upsertStoryKeyframe(kfs, {
    targetType: 'actor',
    targetId: 'lead',
    timeSec: 2.02,
    easing: 'hold',
    x: 1.2,
  });
  assert.equal(kfs.length, 2);
  assert.equal(kfs[1].x, 1.2);

  const withoutFirst = removeStoryKeyframe(kfs, kfs[0].id);
  assert.equal(withoutFirst.length, 1);

  assert.equal(clearTargetKeyframes(kfs, 'actor', 'lead').length, 0);
});

test('resolveStorySceneFrame interpolates characters, extra actors, vehicles, and camera shots', () => {
  const sc = makeSampleScene();
  let kfs = applyMotionPresetKeyframes([], 'walk-across', 'lead', { durationSec: 6 });
  kfs = applyMotionPresetKeyframes(kfs, 'drive-across', 'car-1', { durationSec: 6, baseZ: -1.0 });
  kfs = applyMotionPresetKeyframes(kfs, 'cam-zoom-in', 'camera', { durationSec: 6 });
  sc.keyframes = kfs;

  const start = resolveStorySceneFrame(sc, 0);
  const mid = resolveStorySceneFrame(sc, 2.85);
  const end = resolveStorySceneFrame(sc, 5.8);

  assert.equal(start.cameraShot, 'fullbody');
  assert.equal(end.cameraShot, 'closeup');

  assert.ok(start.actors.lead.x < mid.actors.lead.x && mid.actors.lead.x < end.actors.lead.x);
  assert.equal(start.actors.lead.action, 'walk');
  assert.equal(end.actors.lead.action, 'stand');

  assert.ok(start.objects[0].x < mid.objects[0].x && mid.objects[0].x < end.objects[0].x);
  assert.equal(start.objects[0].driving, true);
  assert.equal(end.objects[0].driving, false);

  // Extra actor still resolves even without keyframes
  assert.equal(mid.actors['extra-1'].x, 1.5);
  assert.equal(mid.actors['extra-1'].action, 'wave');
});

test('multi-actor list, speakerId, and effective scene duration behave accurately', () => {
  const sc = makeSampleScene();
  const actors = getSceneActorsList(sc);
  assert.equal(actors.length, 3);
  assert.deepEqual(
    actors.map((a) => a.id),
    ['lead', 'partner', 'extra-1']
  );

  assert.equal(resolveDialogueSpeakerId(sc.dialogues[0]), 'extra-1');
  assert.equal(resolveDialogueSpeakerId({ speaker: 'right' }), 'partner');
  assert.equal(resolveDialogueSpeakerId({ speaker: 'left' }), 'lead');

  sc.sceneDurationSec = 10;
  assert.equal(getStorySceneDurationSec(sc), 10);

  // Extended timeline lengths up to 300s (5 minutes per scene)
  sc.sceneDurationSec = 120;
  assert.equal(getStorySceneDurationSec(sc), 120);
  sc.sceneDurationSec = 500;
  assert.equal(getStorySceneDurationSec(sc), 300);
});

test('blank scratch story project starts clean with empty dialogues, objects, and keyframes', async () => {
  const { createBlankStoryProject } = await import('../src/config/storyPresets.ts');
  const { clampSceneDurationSec } = await import('../src/engine/storyKeyframeEngine.ts');

  const blank = createBlankStoryProject({
    title: 'मेरी टेस्ट कहानी',
    aspectRatio: '16:9',
    durationSec: 45,
    backgroundId: 'cartoon-studio',
    partnerEnabled: false,
  });
  assert.equal(blank.title, 'मेरी टेस्ट कहानी');
  assert.equal(blank.aspectRatio, '16:9');
  assert.equal(blank.scenes.length, 1);
  assert.equal(blank.scenes[0].objects.length, 0);
  assert.equal(blank.scenes[0].dialogues.length, 0);
  assert.equal(blank.scenes[0].keyframes.length, 0);
  assert.equal(blank.scenes[0].partnerEnabled, false);
  assert.equal(blank.scenes[0].sceneDurationSec, 45);
  assert.equal(clampSceneDurationSec(1), 2.5);
  assert.equal(clampSceneDurationSec(999), 300);
});

