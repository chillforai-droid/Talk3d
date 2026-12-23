import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CHARACTERS } from '../src/config/appConfig.ts';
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

test('Veer unique cartoon human hero is registered at top of CHARACTERS and builds cleanly', () => {
  const veer = CHARACTERS.find((c) => c.id === 'veer-hero');
  assert.ok(veer, 'Expected veer-hero in CHARACTERS');
  assert.equal(CHARACTERS[0].id, 'veer-hero', 'Expected Veer to lead the built-in showcase');
  assert.equal(veer.archetype, 'veer');
  assert.equal(veer.speciesGroup, 'human');
  assert.equal(veer.featured, true);

  const rig = buildTalkingCharacter(veer, true);
  assert.ok(rig.root instanceof THREE.Group);
  assert.ok(rig.mixer instanceof THREE.AnimationMixer);
  assert.ok(rig.headMorphMesh instanceof THREE.Mesh);

  let meshCount = 0;
  rig.root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) meshCount++;
  });
  assert.ok(meshCount >= 40, `Expected richly composed multi-part hero (>=40 meshes), got ${meshCount}`);

  // Verify grounding flush at y = 0 (tolerance 0.01)
  rig.root.updateMatrixWorld(true);
  const bbox = new THREE.Box3().setFromObject(rig.root);
  assert.ok(
    Math.abs(bbox.min.y) <= 0.015,
    `Expected Veer sneakers grounded at y=0, got min.y=${bbox.min.y.toFixed(4)}`
  );
  assert.ok(
    bbox.max.y > 1.75 && bbox.max.y < 2.2,
    `Expected Veer height ~1.9-2.1m matching Studio cameras, got max.y=${bbox.max.y.toFixed(4)}`
  );

  // Exercise idle closed mouth vs speaking AA open mouth
  const zeroV = { rest: 1, AA: 0, EE: 0, IH: 0, OH: 0, OU: 0, FV: 0, MBP: 0 };
  rig.update(
    { timeSec: 0.2, isSpeaking: false, energy: 0, onsetStrength: 0, visemes: zeroV, reaction: 'funny', action: 'stand' },
    0.05
  );
  const bodyPivot = rig.root.getObjectByName('veer_body_pivot');
  assert.ok(bodyPivot, 'Expected veer_body_pivot');

  // Exercise all actions & reactions with zero NaNs and clean Motion Mimic override
  for (let i = 0; i < ACTIONS.length; i++) {
    const action = ACTIONS[i];
    const reaction = REACTIONS[i % REACTIONS.length];
    rig.update(
      {
        timeSec: 0.4 + i * 0.15,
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

  // Motion Mimic customPoseOverride check
  rig.update(
    {
      timeSec: 3.1,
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
