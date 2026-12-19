import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  computeBaselineHipY,
  createDemoMotionClip,
  retargetLandmarksToPose,
  sampleMotionClip,
  smoothMotionFrames,
} from '../src/engine/motionRetargeter.ts';
import { createActionSmoother, updateActionPose } from '../src/engine/actionAnimator.ts';

function makeStandingLandmarks() {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.99 }));
  lm[0] = { x: 0.5, y: 0.2, z: -0.05, visibility: 0.99 }; // nose
  lm[7] = { x: 0.46, y: 0.2, z: 0, visibility: 0.99 }; // left ear
  lm[8] = { x: 0.54, y: 0.2, z: 0, visibility: 0.99 }; // right ear
  lm[11] = { x: 0.42, y: 0.34, z: 0, visibility: 0.99 }; // left shoulder
  lm[12] = { x: 0.58, y: 0.34, z: 0, visibility: 0.99 }; // right shoulder
  lm[13] = { x: 0.38, y: 0.48, z: 0, visibility: 0.99 }; // left elbow
  lm[14] = { x: 0.62, y: 0.48, z: 0, visibility: 0.99 }; // right elbow
  lm[15] = { x: 0.36, y: 0.6, z: -0.05, visibility: 0.99 }; // left wrist
  lm[16] = { x: 0.64, y: 0.6, z: -0.05, visibility: 0.99 }; // right wrist
  lm[23] = { x: 0.44, y: 0.58, z: 0, visibility: 0.99 }; // left hip
  lm[24] = { x: 0.56, y: 0.58, z: 0, visibility: 0.99 }; // right hip
  lm[25] = { x: 0.44, y: 0.76, z: 0, visibility: 0.99 }; // left knee
  lm[26] = { x: 0.56, y: 0.76, z: 0, visibility: 0.99 }; // right knee
  lm[27] = { x: 0.44, y: 0.94, z: 0, visibility: 0.99 }; // left ankle
  lm[28] = { x: 0.56, y: 0.94, z: 0, visibility: 0.99 }; // right ankle
  return lm;
}

test('retargetLandmarksToPose maps raised arms, squat bounce, and finite angles cleanly', () => {
  const raised = makeStandingLandmarks();
  // Raise both arms overhead and squat slightly
  raised[13] = { x: 0.34, y: 0.22, z: -0.08, visibility: 0.99 };
  raised[15] = { x: 0.36, y: 0.1, z: -0.1, visibility: 0.99 };
  raised[14] = { x: 0.66, y: 0.22, z: -0.08, visibility: 0.99 };
  raised[16] = { x: 0.64, y: 0.1, z: -0.1, visibility: 0.99 };
  raised[23].y = 0.68;
  raised[24].y = 0.68;

  const baseHip = computeBaselineHipY([makeStandingLandmarks()]);
  assert.ok(Math.abs(baseHip - 0.58) < 0.01);

  const pose = retargetLandmarksToPose(raised, 0.5, { baselineHipY: baseHip });
  assert.equal(pose.armOverrideBlend, 1);
  assert.equal(pose.stoolScale, 0);
  assert.ok(pose.leftArmAddX < -1.2, `Expected left arm raised, got ${pose.leftArmAddX}`);
  assert.ok(pose.rightArmAddX < -1.2, `Expected right arm raised, got ${pose.rightArmAddX}`);
  assert.ok(pose.bodyY < -0.05, `Expected crouch drop, got ${pose.bodyY}`);
  for (const [k, v] of Object.entries(pose)) {
    assert.ok(Number.isFinite(v), `Non-finite pose channel ${k}=${v}`);
  }
});

test('retargetLandmarksToPose respects mirrorX swap without NaNs', () => {
  const lm = makeStandingLandmarks();
  lm[14] = { x: 0.72, y: 0.2, z: -0.12, visibility: 0.99 }; // raise anatomical right arm high
  lm[16] = { x: 0.74, y: 0.08, z: -0.15, visibility: 0.99 };

  const normal = retargetLandmarksToPose(lm, 0.2, { mirrorX: false });
  const mirrored = retargetLandmarksToPose(lm, 0.2, { mirrorX: true });

  assert.ok(normal.rightArmAddX < normal.leftArmAddX - 0.5);
  assert.ok(mirrored.leftArmAddX < mirrored.rightArmAddX - 0.5);
});

test('smoothMotionFrames reduces high-frequency jitter while preserving frame count', () => {
  const noisy = Array.from({ length: 12 }, (_, i) => ({
    timeSec: i * 0.1,
    bodyY: i % 2 === 0 ? 0.2 : -0.2,
    armOverrideBlend: 1,
  }));
  const smoothed = smoothMotionFrames(noisy, 0.4);
  assert.equal(smoothed.length, noisy.length);
  const peakRaw = Math.max(...noisy.map((f) => Math.abs(f.bodyY)));
  const peakSmooth = Math.max(...smoothed.map((f) => Math.abs(f.bodyY)));
  assert.ok(peakSmooth < peakRaw, `Expected smoothing to attenuate jitter (${peakSmooth} < ${peakRaw})`);
});

test('createDemoMotionClip and sampleMotionClip support dance & acting loops smoothly', () => {
  for (const style of ['dance', 'acting']) {
    const clip = createDemoMotionClip(style);
    assert.ok(clip.isDemo);
    assert.ok(clip.frames.length > 20);
    const mid = sampleMotionClip(clip, clip.durationSec * 0.5, true);
    const wrap = sampleMotionClip(clip, clip.durationSec + 0.25, true);
    const direct = sampleMotionClip(clip, 0.25, true);
    assert.ok(mid && wrap && direct);
    assert.ok(Math.abs((wrap.leftArmAddX ?? 0) - (direct.leftArmAddX ?? 0)) < 0.001);
  }
});

test('updateActionPose consumes customPoseOverride cleanly and hides studio stool', () => {
  const smoother = createActionSmoother();
  let last = null;
  for (let i = 0; i < 40; i++) {
    last = updateActionPose(smoother, 'stand', i * 0.02, 0.1, 0.02, {
      hideStool: false,
      customPoseOverride: {
        bodyY: 0.12,
        leftArmAddX: -2.1,
        rightArmAddZ: 0.9,
        armOverrideBlend: 1,
        stoolScale: 0,
      },
    });
  }
  assert.ok(last);
  assert.ok(Math.abs(last.leftArmAddX - -2.1) < 0.05);
  assert.ok(Math.abs(last.rightArmAddZ - 0.9) < 0.05);
  assert.ok(Math.abs(last.bodyY - 0.12) < 0.02);
  assert.equal(last.stoolScale, 0);
});

test('all character rigs reset bodyPivot transforms per frame and isolate customPoseOverride', () => {
  for (const file of [
    'src/engine/characterRig.ts',
    'src/engine/ironDoomRig.ts',
    'src/engine/animalRig.ts',
  ]) {
    const src = readFileSync(file, 'utf8');
    assert.ok(
      src.includes('bodyPivot.position.y = 0.02;\n    bodyPivot.rotation.set(0, 0, 0);'),
      `Expected ${file} to reset bodyPivot position/rotation before archetype/reaction branches`
    );
    assert.ok(
      src.includes('const hasCustomMotion = Boolean(state.customPoseOverride);'),
      `Expected ${file} to apply customPoseOverride directly without stacking reaction motion`
    );
  }

  for (const file of [
    'src/engine/imageTo3dRig.ts',
    'src/engine/fiveStarsRig.ts',
    'src/engine/gltfCharacterAdapter.ts',
  ]) {
    const src = readFileSync(file, 'utf8');
    assert.ok(
      src.includes('customPoseOverride'),
      `Expected ${file} to consume customPoseOverride`
    );
  }
});

test('Motion Mimic allows free video processing preview, gates download/export, and links from Home', () => {
  const mimicSrc = readFileSync('src/components/MotionMimicView.tsx', 'utf8');
  const processStart = mimicSrc.indexOf('const handleProcessVideo = async () =>');
  const exportStart = mimicSrc.indexOf('const handleExportVideo = async () =>');
  assert.ok(processStart > 0 && exportStart > processStart);
  const processBody = mimicSrc.slice(processStart, exportStart);
  assert.ok(!processBody.includes('if (!isSubscribed)'), 'Expected handleProcessVideo to allow free preview');
  const exportBody = mimicSrc.slice(exportStart, exportStart + 400);
  assert.ok(exportBody.includes('if (!isSubscribed)'), 'Expected handleExportVideo to stay subscription-gated');

  const homeSrc = readFileSync('src/components/HomeView.tsx', 'utf8');
  assert.ok(homeSrc.includes('onOpenMotionMimic'), 'Expected HomeView to include Video → 3D Dance button');
  const appSrc = readFileSync('src/App.tsx', 'utf8');
  assert.ok(appSrc.includes("onOpenMotionMimic={() => navigateTo('motion-mimic')}"));
});

test('Motion Mimic lighting, built-in rig rendering, GLB face alignment, and morph aliases stay clean', () => {
  const mimicSrc = readFileSync('src/components/MotionMimicView.tsx', 'utf8');
  assert.ok(mimicSrc.includes('RoomEnvironment'), 'Expected MotionMimicView to attach RoomEnvironment IBL');
  assert.ok(mimicSrc.includes('scene.environment = envTex'), 'Expected MotionMimicView to set scene.environment');
  assert.ok(
    mimicSrc.includes("selectedChar.glbUrl.startsWith('/models/')"),
    'Expected MotionMimicView to render procedural rigs for built-in /models/*.glb characters'
  );

  const adapterSrc = readFileSync('src/engine/gltfCharacterAdapter.ts', 'utf8');
  assert.ok(
    adapterSrc.includes("smile: ['mouthSmile', 'mouthSmileLeft', 'mouthSmileRight', 'smile'],"),
    'Expected smile alias group not to duplicate exprHappy'
  );
  assert.ok(
    adapterSrc.includes("angry: ['exprAngry'],"),
    'Expected angry alias group not to duplicate browDownLeft/Right'
  );

  const genSrc = readFileSync('scripts/generate-five-characters-glb.mjs', 'utf8');
  assert.ok(genSrc.includes('new THREE.Vector3(0, 1.72, 0.01)'), 'Expected headCenter.y to align at 1.72');
  assert.ok(genSrc.includes("addBone('LeftEye', head, -0.075, 0.055, 0.192)"), 'Expected LeftEye z=0.192');
  assert.ok(genSrc.includes("addBone('RightEye', head, 0.075, 0.055, 0.192)"), 'Expected RightEye z=0.192');
  assert.ok(!genSrc.includes('beardJaw.rotation.y = Math.PI'), 'Expected beardJaw not to face backward');
});

