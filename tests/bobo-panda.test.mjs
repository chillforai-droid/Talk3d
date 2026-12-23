import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CHARACTERS, isAnimalArchetype } from '../src/config/appConfig.ts';
import { buildTalkingCharacter } from '../src/engine/characterRig.ts';

const ACTIONS = [
  'stand',
  'sit',
  'standup',
  'walk',
  'run',
  'dance',
  'wave',
  'jump',
  'work-dig',
  'work-chop',
  'work-sweep',
  'work-cook',
  'work-swing',
  'lie-relax',
  'drive',
];

const REACTIONS = [
  'funny',
  'sad',
  'laughing',
  'crying',
  'angry',
  'love',
  'shocked',
  'scared',
  'party',
  'sleepy',
];

test('Bobo unique cartoon panda animal hero is registered and animates cleanly', () => {
  const bobo = CHARACTERS.find((c) => c.id === 'bobo-panda');
  assert.ok(bobo, 'Expected bobo-panda in CHARACTERS');
  assert.equal(CHARACTERS[1].id, 'bobo-panda', 'Expected Bobo right behind Veer at top of built-in showcase');
  assert.equal(bobo.archetype, 'panda');
  assert.equal(bobo.speciesGroup, 'animal');
  assert.equal(isAnimalArchetype(bobo.archetype), true);
  assert.equal(bobo.featured, true);

  const rig = buildTalkingCharacter(bobo, true);
  assert.ok(rig.root instanceof THREE.Group);
  assert.ok(rig.mixer instanceof THREE.AnimationMixer);
  assert.ok(rig.headMorphMesh instanceof THREE.Mesh);

  let meshCount = 0;
  rig.root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) meshCount++;
  });
  assert.ok(meshCount >= 40, `Expected richly composed multi-part panda hero (>=40 meshes), got ${meshCount}`);

  // Verify grounding flush at y = 0 (tolerance 0.015)
  rig.root.updateMatrixWorld(true);
  const bbox = new THREE.Box3().setFromObject(rig.root);
  assert.ok(
    Math.abs(bbox.min.y) <= 0.015,
    `Expected Bobo feet grounded at y=0, got min.y=${bbox.min.y.toFixed(4)}`
  );
  assert.ok(
    bbox.max.y > 1.6 && bbox.max.y < 2.1,
    `Expected Bobo height ~1.7-1.95m matching Studio cameras, got max.y=${bbox.max.y.toFixed(4)}`
  );

  const jawPivot = rig.root.getObjectByName('bobo_jaw_pivot');
  const bodyPivot = rig.root.getObjectByName('bobo_body_pivot');
  assert.ok(jawPivot, 'Expected articulated bobo_jaw_pivot for lip-sync');
  assert.ok(bodyPivot, 'Expected bobo_body_pivot');

  // Idle closed mouth vs speaking AA open jaw
  const zeroV = { rest: 1, AA: 0, EE: 0, IH: 0, OH: 0, OU: 0, FV: 0, MBP: 0 };
  rig.update(
    { timeSec: 0.2, isSpeaking: false, energy: 0, onsetStrength: 0, visemes: zeroV, reaction: 'funny', action: 'stand' },
    0.05
  );
  const closedJawX = jawPivot.rotation.x;
  for (let k = 0; k < 6; k++) {
    rig.update(
      {
        timeSec: 0.4 + k * 0.04,
        isSpeaking: true,
        energy: 0.85,
        onsetStrength: 0.5,
        visemes: { rest: 0, AA: 0.95, EE: 0, IH: 0, OH: 0.2, OU: 0, FV: 0, MBP: 0 },
        reaction: 'funny',
        action: 'stand',
      },
      0.04
    );
  }
  assert.ok(jawPivot.rotation.x > closedJawX + 0.15, 'Expected jaw to open noticeably during AA speech');

  // Exercise all 15 actions & 10 reactions with zero NaNs
  for (let i = 0; i < ACTIONS.length; i++) {
    const action = ACTIONS[i];
    const reaction = REACTIONS[i % REACTIONS.length];
    rig.update(
      {
        timeSec: 1.0 + i * 0.15,
        isSpeaking: i % 2 === 0,
        energy: i % 2 === 0 ? 0.72 : 0.05,
        onsetStrength: i % 2 === 0 ? 0.5 : 0,
        visemes:
          i % 2 === 0
            ? { rest: 0, AA: 0.85, EE: 0.1, IH: 0, OH: 0.2, OU: 0, FV: 0, MBP: 0 }
            : zeroV,
        reaction,
        action,
      },
      0.04
    );
    assert.ok(Number.isFinite(bodyPivot.position.y), `bodyY must be finite for ${action}`);
    assert.ok(Number.isFinite(bodyPivot.rotation.x), `bodyRotX must be finite for ${action}`);
    assert.ok(Number.isFinite(bodyPivot.rotation.y), `bodyRotY must be finite for ${action}`);
    assert.ok(Number.isFinite(bodyPivot.rotation.z), `bodyRotZ must be finite for ${action}`);
  }

  // Motion Mimic override check
  rig.update(
    {
      timeSec: 3.5,
      isSpeaking: true,
      energy: 0.8,
      onsetStrength: 0.3,
      visemes: { rest: 0, AA: 0.4, EE: 0.6, IH: 0, OH: 0, OU: 0, FV: 0, MBP: 0 },
      reaction: 'party',
      action: 'dance',
      customPoseOverride: {
        bodyY: 0.12,
        leftArmAddX: -1.1,
        rightArmAddX: -0.9,
        leftElbowAddX: -0.5,
        rightElbowAddX: -0.4,
        headAddY: 0.25,
        armOverrideBlend: 1,
      },
    },
    0.04
  );
  assert.ok(Number.isFinite(bodyPivot.position.y));

  rig.dispose();
});
