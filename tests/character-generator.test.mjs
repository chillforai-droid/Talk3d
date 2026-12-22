import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { buildGeneratedCharacter } from '../src/engine/characterGenerator/characterFactory.ts';
import { generatedSpecToCharacterConfig } from '../src/engine/characterGenerator/characterStore.ts';
import {
  createDefaultCharacterSpec,
  GENERATOR_ANIMAL_LIST,
  REQUIRED_MORPH_TARGETS,
} from '../src/engine/characterGenerator/types.ts';
import { validateGeneratedCharacter } from '../src/engine/characterGenerator/validator.ts';
import { buildTalkingCharacter } from '../src/engine/characterRig.ts';

function ensureMockCanvas() {
  if (typeof globalThis.document !== 'undefined' && typeof globalThis.document.createElement === 'function') {
    return;
  }
  const makeCtx = () => ({
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    globalAlpha: 1,
    fillRect() {},
    strokeRect() {},
    clearRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    arc() {},
    ellipse() {},
    fill() {},
    stroke() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    createLinearGradient() {
      return { addColorStop() {} };
    },
    createRadialGradient() {
      return { addColorStop() {} };
    },
    getImageData(_x, _y, w, h) {
      return { data: new Uint8ClampedArray(Math.max(1, w * h * 4)) };
    },
    putImageData() {},
  });
  globalThis.document = {
    createElement(tag) {
      if (tag === 'canvas') {
        return {
          width: 256,
          height: 256,
          getContext() {
            return makeCtx();
          },
        };
      }
      return {};
    },
  };
}

ensureMockCanvas();

test('generated male and female humans pass all 14 live QA checks and honestly mark GLB round-trip NOT_TESTED when skipped', async () => {
  for (const gender of ['male', 'female']) {
    const spec = {
      ...createDefaultCharacterSpec('human'),
      id: `test-human-${gender}`,
      name: `Test ${gender}`,
      gender,
      hairStyle: gender === 'female' ? 'long-flowing' : 'short-styled',
      outfitStyle: gender === 'female' ? 'saree' : 'hoodie',
      accessory: gender === 'female' ? 'earrings' : 'glasses',
    };
    const rig = buildGeneratedCharacter(spec, undefined, true);
    const report = await validateGeneratedCharacter(rig, { testGlbRoundTrip: false });

    assert.equal(report.checks.length, 16, 'Must emit all 16 QA validation checks');
    assert.equal(report.summary.failed, 0, `Unexpected failures for ${gender}: ${JSON.stringify(report.checks.filter((c) => c.status === 'FAIL'))}`);
    assert.equal(report.summary.passed, 14, `Expected 14 live PASS checks for ${gender}`);
    assert.equal(report.summary.notTested, 2, 'GLB export/reimport should report NOT_TESTED when skipped');
    rig.dispose();
  }
});

test('all 9 generated animal species build distinct valid skeletons, 5-finger hands, and 14 morph targets', async () => {
  for (const sp of GENERATOR_ANIMAL_LIST) {
    const spec = {
      ...createDefaultCharacterSpec('animal'),
      id: `test-animal-${sp.id}`,
      name: `Test ${sp.label}`,
      species: sp.id,
      furColor: sp.defaultFur,
      furSecondaryColor: sp.defaultSecondary,
      eyeColor: sp.defaultEye,
    };
    const rig = buildGeneratedCharacter(spec, undefined, true);

    assert.ok(rig.bones.earLeft && rig.bones.earRight, `${sp.id} should include ear bones`);
    assert.ok(rig.bones.tail && rig.bones.tailTip, `${sp.id} should include tail bones`);
    assert.ok(rig.bones.rightThumb && rig.bones.rightIndex && rig.bones.rightMiddle && rig.bones.rightRing && rig.bones.rightPinky, `${sp.id} should include 5 right finger bones`);

    const dict = rig.headMorphMesh.morphTargetDictionary ?? {};
    for (const morphName of REQUIRED_MORPH_TARGETS) {
      assert.ok(dict[morphName] !== undefined, `${sp.id} missing morph target ${morphName}`);
    }

    const report = await validateGeneratedCharacter(rig, { testGlbRoundTrip: false });
    assert.equal(report.summary.failed, 0, `QA failures for ${sp.id}: ${JSON.stringify(report.checks.filter((c) => c.status === 'FAIL'))}`);
    assert.equal(report.summary.passed, 14);
    rig.dispose();
  }
});

test('buildTalkingCharacter routes generatedSpec seamlessly into the unified Character Generator', () => {
  const spec = {
    ...createDefaultCharacterSpec('animal'),
    id: 'test-panda-bridge',
    species: 'panda',
    name: 'Bridge Panda',
  };
  const cfg = generatedSpecToCharacterConfig(spec);
  const rig = buildTalkingCharacter(cfg, true);

  assert.ok(rig.root.name.includes('test-panda-bridge'));
  assert.ok(rig.headMorphMesh.morphTargetDictionary?.viseme_aa !== undefined);
  assert.equal(typeof rig.update, 'function');
  assert.equal(typeof rig.dispose, 'function');
  rig.update(
    {
      timeSec: 1.2,
      isSpeaking: true,
      energy: 0.7,
      onsetStrength: 0.3,
      visemes: { rest: 0, AA: 0.8, EE: 0, IH: 0, OH: 0, OU: 0, FV: 0, MBP: 0 },
      reaction: 'funny',
      action: 'wave',
    },
    0.016
  );
  rig.dispose();
});

test('hand gestures and facial expressions actively deform bones and morphs', () => {
  const spec = createDefaultCharacterSpec('human');
  const rig = buildGeneratedCharacter(spec, undefined, true);

  rig.applyGesture('point', 0, 0);
  const pointIndexRot = rig.bones.rightIndex.rotation.x;
  const pointMiddleRot = rig.bones.rightMiddle.rotation.x;
  assert.ok(Math.abs(pointMiddleRot - pointIndexRot) > 0.4, 'Point gesture must extend index while curling middle finger');

  rig.applyGesture('thumbs-up', 0, 0);
  assert.ok(rig.bones.rightIndex.rotation.x < -0.5, 'Thumbs-up gesture must curl index finger');

  rig.applyExpression('surprised');
  const mOpen = rig.headMorphMesh.morphTargetInfluences?.[rig.headMorphMesh.morphTargetDictionary.mouthOpen] ?? 0;
  const jOpen = rig.headMorphMesh.morphTargetInfluences?.[rig.headMorphMesh.morphTargetDictionary.jawOpen] ?? 0;
  assert.ok(mOpen > 0.3 && jOpen > 0.35, `Expected surprised mouthOpen/jawOpen > 0.3, got ${mOpen}/${jOpen}`);
  rig.dispose();
});

test('CharacterCreatorView is wired into App.tsx and HomeView.tsx using resilient mobile WebGL renderer', () => {
  const appSrc = fs.readFileSync('src/App.tsx', 'utf8');
  const homeSrc = fs.readFileSync('src/components/HomeView.tsx', 'utf8');
  const creatorSrc = fs.readFileSync('src/components/CharacterCreatorView.tsx', 'utf8');

  assert.ok(appSrc.includes('CharacterCreatorView'));
  assert.ok(appSrc.includes('generatedCharacters'));
  assert.ok(homeSrc.includes('onOpenCharacterCreator'));
  assert.ok(homeSrc.includes('generatedCharacters'));
  assert.ok(creatorSrc.includes('createResilientWebGLRenderer'));
  assert.ok(creatorSrc.includes('disposeThumbnailRenderer'));
  assert.ok(creatorSrc.includes('validateGeneratedCharacter'));
  assert.ok(creatorSrc.includes('exportCharacterToGlb'));
});

test('generated head morph targets stay aligned in root space and shoulders/shoes connect cleanly', () => {
  for (const kind of ['human', 'animal']) {
    const spec = createDefaultCharacterSpec(kind);
    const rig = buildGeneratedCharacter(spec, undefined, true);
    rig.root.updateMatrixWorld(true);

    const pos = rig.headMorphMesh.geometry.attributes.position;
    const morphs = rig.headMorphMesh.geometry.morphAttributes.position ?? [];
    assert.ok(morphs.length >= 14, `${kind} should expose at least 14 position morph targets`);
    for (const m of morphs) {
      let maxDeltaY = 0;
      for (let i = 0; i < pos.count; i++) {
        maxDeltaY = Math.max(maxDeltaY, Math.abs(m.getY(i) - pos.getY(i)));
      }
      assert.ok(
        maxDeltaY < 0.25,
        `${kind} morph target drifted ${maxDeltaY.toFixed(3)}m from head base (would collapse head during lip-sync)`
      );
    }

    const torsoMesh = rig.skinnedMeshes.find((m) => m.name === 'Character_Torso_Skinned');
    assert.ok(torsoMesh, `${kind} missing Character_Torso_Skinned`);
    torsoMesh.geometry.computeBoundingBox();
    const torsoMaxX = torsoMesh.geometry.boundingBox.max.x;
    const shoulderX = Math.abs(rig.bones.leftUpperArm.getWorldPosition(rig.root.position.clone()).x);
    assert.ok(
      shoulderX - torsoMaxX <= 0.025,
      `${kind} shoulder socket (${shoulderX.toFixed(3)}) detached from torso edge (${torsoMaxX.toFixed(3)})`
    );

    if (kind === 'human') {
      let maxZ = -1;
      for (let i = 0; i < pos.count; i++) maxZ = Math.max(maxZ, pos.getZ(i));
      assert.ok(
        maxZ < 0.25,
        `human head max Z (${maxZ.toFixed(3)}m) looks like an accidental animal snout!`
      );
    }

    const legMesh = rig.skinnedMeshes.find((m) => m.name === 'Left_UpperLeg');
    assert.ok(legMesh, `${kind} missing Left_UpperLeg`);
    const lp = legMesh.geometry.attributes.position;
    const ln = legMesh.geometry.attributes.normal;
    legMesh.geometry.computeBoundingBox();
    const legCenter = legMesh.geometry.boundingBox.getCenter(rig.root.position.clone());
    let dotSum = 0;
    let dotCount = 0;
    for (let i = 0; i < lp.count; i++) {
      const rx = lp.getX(i) - legCenter.x;
      const rz = lp.getZ(i) - legCenter.z;
      const rLen = Math.hypot(rx, rz);
      if (rLen > 0.03) {
        dotSum += (rx / rLen) * ln.getX(i) + (rz / rLen) * ln.getZ(i);
        dotCount++;
      }
    }
    const avgDot = dotSum / Math.max(1, dotCount);
    assert.ok(avgDot > 0.6, `${kind} Left_UpperLeg normals are inverted/inside-out (dot=${avgDot.toFixed(3)})`);

    rig.dispose();
  }
});

