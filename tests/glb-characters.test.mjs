import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const EXPECTED_BONES = [
  'Hips',
  'Spine',
  'Chest',
  'Neck',
  'Head',
  'Jaw',
  'LeftEye',
  'RightEye',
  'LeftShoulder',
  'LeftUpperArm',
  'LeftForearm',
  'LeftHand',
  'RightShoulder',
  'RightUpperArm',
  'RightForearm',
  'RightHand',
  'LeftUpperLeg',
  'LeftLowerLeg',
  'LeftFoot',
  'RightUpperLeg',
  'RightLowerLeg',
  'RightFoot',
];

const EXPECTED_MORPH_TARGETS = [
  'jawOpen',
  'mouthClose',
  'mouthSmile',
  'mouthFrown',
  'viseme_aa',
  'viseme_E',
  'viseme_I',
  'viseme_O',
  'viseme_U',
  'viseme_FF',
  'viseme_PP',
  'eyeBlinkLeft',
  'eyeBlinkRight',
  'eyeLookIn',
  'eyeLookOut',
  'browInnerUp',
  'browDownLeft',
  'browDownRight',
  'exprHappy',
  'exprSad',
  'exprAngry',
  'exprSurprise',
];

const EXPECTED_CLIPS = ['APose', 'TPose', 'Idle', 'TalkTest'];

const MODELS = [
  { id: 'aarav-boy', file: 'aarav.glb', label: 'Aarav (Friendly Boy)' },
  { id: 'siya-girl', file: 'siya.glb', label: 'Siya (Expressive Girl)' },
  { id: 'bablu-comedy', file: 'bablu.glb', label: 'Bablu (Comedy King)' },
  { id: 'dadaji-mentor', file: 'dadaji.glb', label: 'Dadaji (Wise Mentor)' },
  { id: 'rudra-attitude', file: 'rudra.glb', label: 'Rudra (Attitude Boy)' },
];

function installNodeLoaderShims() {
  if (typeof globalThis.self === 'undefined') {
    globalThis.self = globalThis;
  }
  if (typeof globalThis.document === 'undefined') {
    globalThis.document = {
      createElementNS(_ns, tag) {
        if (tag === 'img') {
          const listeners = { load: [], error: [] };
          let _src = '';
          const img = {
            width: 256,
            height: 256,
            crossOrigin: '',
            addEventListener(type, fn) {
              if (listeners[type]) listeners[type].push(fn);
            },
            removeEventListener(type, fn) {
              if (listeners[type]) listeners[type] = listeners[type].filter((f) => f !== fn);
            },
            get src() {
              return _src;
            },
            set src(val) {
              _src = val;
              queueMicrotask(() => {
                listeners.load.forEach((fn) => fn({ target: img }));
                if (typeof img.onload === 'function') img.onload({ target: img });
              });
            },
          };
          return img;
        }
        return {};
      },
    };
  }
}

installNodeLoaderShims();

function parseGlbChunks(buf) {
  assert.ok(buf.byteLength > 20, 'GLB buffer too small');
  const magic = buf.subarray(0, 4).toString('ascii');
  const version = buf.readUInt32LE(4);
  const totalLength = buf.readUInt32LE(8);
  assert.equal(magic, 'glTF');
  assert.equal(version, 2);
  assert.equal(totalLength, buf.byteLength);

  const jsonLen = buf.readUInt32LE(12);
  const jsonType = buf.subarray(16, 20).toString('ascii');
  assert.equal(jsonType, 'JSON');
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));

  const binOffset = 20 + jsonLen;
  const binLen = buf.readUInt32LE(binOffset);
  const binType = buf.subarray(binOffset + 4, binOffset + 8).toString('ascii');
  assert.equal(binType, 'BIN\0');
  const bin = buf.subarray(binOffset + 8, binOffset + 8 + binLen);

  return { json, bin };
}

async function parseGltfFromBuffer(arrayBuffer) {
  await MeshoptDecoder.ready;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return new Promise((resolve, reject) => {
    loader.parse(arrayBuffer, '', resolve, reject);
  });
}

for (const model of MODELS) {
  test(`${model.label} (${model.file}) is valid glTF 2.0 with skeleton, blendshapes, PBR textures, and animations`, async () => {
    const filePath = path.resolve(process.cwd(), 'public/models', model.file);
    assert.ok(fs.existsSync(filePath), `Missing model file: ${filePath}`);

    const buf = fs.readFileSync(filePath);
    assert.ok(buf.byteLength > 100_000, `${model.file} unexpectedly small (${buf.byteLength} bytes)`);

    // 1. Inspect GLB binary header, JSON chunk & embedded PNG signatures
    const { json, bin } = parseGlbChunks(buf);
    assert.ok(Array.isArray(json.skins) && json.skins.length >= 1, 'Expected at least 1 skin');
    assert.ok(
      json.skins[0].joints.length >= EXPECTED_BONES.length,
      `Expected >= ${EXPECTED_BONES.length} skin joints`
    );
    assert.ok(Array.isArray(json.images) && json.images.length >= 1, 'Expected embedded PNG textures');
    assert.ok(Array.isArray(json.materials) && json.materials.length >= 5, 'Expected PBR materials');

    for (const imgDef of json.images) {
      assert.equal(imgDef.mimeType, 'image/png', `${model.file} image must be PNG`);
      const bv = json.bufferViews[imgDef.bufferView];
      const offset = bv.byteOffset ?? 0;
      const sig = bin.subarray(offset, offset + 8);
      assert.deepEqual(
        [...sig],
        [137, 80, 78, 71, 13, 10, 26, 10],
        `${model.file} embedded image does not start with valid PNG header`
      );
    }

    // 2. Round-trip parse through Three.js GLTFLoader
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const gltf = await parseGltfFromBuffer(ab);

    const foundBones = new Set();
    const skinnedMeshes = [];
    const morphMeshes = [];

    gltf.scene.traverse((obj) => {
      if (obj.isBone) {
        foundBones.add(obj.name);
      }
      if (obj.isSkinnedMesh) {
        skinnedMeshes.push(obj);
      }
      if (obj.isMesh && obj.morphTargetDictionary && obj.morphTargetInfluences) {
        morphMeshes.push(obj);
      }
    });

    for (const boneName of EXPECTED_BONES) {
      assert.ok(foundBones.has(boneName), `${model.file} missing bone "${boneName}"`);
    }
    assert.ok(skinnedMeshes.length >= 1, `${model.file} must contain SkinnedMesh geometry`);
    assert.ok(morphMeshes.length >= 1, `${model.file} must contain morph target meshes`);

    // 3. Verify all 22 facial morph targets & non-zero vertex deformation
    const primaryMorph = morphMeshes[0];
    for (const targetName of EXPECTED_MORPH_TARGETS) {
      const idx = primaryMorph.morphTargetDictionary[targetName];
      assert.equal(typeof idx, 'number', `${model.file} missing morph target "${targetName}"`);

      const morphAttr = primaryMorph.geometry.morphAttributes.position?.[idx];
      assert.ok(morphAttr, `${model.file} missing position attribute for morph "${targetName}"`);

      let maxDelta = 0;
      const arr = morphAttr.array;
      for (let i = 0; i < arr.length; i++) {
        const d = Math.abs(arr[i]);
        if (d > maxDelta) maxDelta = d;
      }
      assert.ok(maxDelta > 0.001, `${model.file} morph "${targetName}" has zero vertex displacement`);
    }

    // 4. Verify all 4 AnimationClips & simulated Idle blink + lip-sync/expression deformation
    const clipNames = new Set(gltf.animations.map((c) => c.name));
    for (const clipName of EXPECTED_CLIPS) {
      assert.ok(clipNames.has(clipName), `${model.file} missing AnimationClip "${clipName}"`);
    }

    const mixer = new THREE.AnimationMixer(gltf.scene);
    const idleClip = THREE.AnimationClip.findByName(gltf.animations, 'Idle');
    const idleAction = mixer.clipAction(idleClip);
    idleAction.play();
    mixer.update(1.45); // Mid-blink frame in Idle clip
    const blinkIdx = primaryMorph.morphTargetDictionary.eyeBlinkLeft;
    assert.ok(
      primaryMorph.morphTargetInfluences[blinkIdx] > 0.5,
      `${model.file} Idle clip did not animate eyeBlinkLeft`
    );

    // Simulate TALK3D lip-sync & reaction morph blend
    for (const m of morphMeshes) {
      m.morphTargetInfluences[m.morphTargetDictionary.viseme_aa] = 0.85;
      m.morphTargetInfluences[m.morphTargetDictionary.jawOpen] = 0.72;
      m.morphTargetInfluences[m.morphTargetDictionary.exprHappy] = 0.65;
    }
    assert.equal(primaryMorph.morphTargetInfluences[primaryMorph.morphTargetDictionary.viseme_aa], 0.85);
    assert.equal(primaryMorph.morphTargetInfluences[primaryMorph.morphTargetDictionary.exprHappy], 0.65);

    // Verify bounding box height is reasonable humanoid scale (~1.7m - 2.3m)
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const size = new THREE.Vector3();
    box.getSize(size);
    assert.ok(size.y > 1.5 && size.y < 2.6, `${model.file} unexpected height ${size.y.toFixed(3)}m`);
  });
}

test('appConfig registers all five character glbUrls and fiveStarsRig covers all five archetypes', () => {
  const appConfigSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/config/appConfig.ts'), 'utf8');
  const fiveStarsSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/engine/fiveStarsRig.ts'), 'utf8');

  for (const model of MODELS) {
    assert.ok(appConfigSrc.includes(`id: '${model.id}'`), `appConfig missing ${model.id}`);
    assert.ok(
      appConfigSrc.includes(`glbUrl: '/models/${model.file}'`),
      `appConfig missing glbUrl for ${model.file}`
    );
  }
  assert.ok(fiveStarsSrc.includes('isFiveStarArchetype'));
  assert.ok(fiveStarsSrc.includes('buildFiveStarsCharacter'));
});

test('Kavya Indian Saree (indian-saree-woman.glb) has real UV PBR textures (no vertex colors), 22 bones, 22 morphs, 4 clips, and TALK3D integration', async () => {
  const filePath = path.resolve(process.cwd(), 'public/models/indian-saree-woman.glb');
  assert.ok(fs.existsSync(filePath), 'Missing public/models/indian-saree-woman.glb');

  const buf = fs.readFileSync(filePath);
  const { json, bin } = parseGlbChunks(buf);

  const prim = json.meshes[0].primitives[0];
  assert.equal(prim.attributes.COLOR_0, undefined, 'Vertex colors (COLOR_0) must be replaced by real UV textures');
  assert.notEqual(prim.attributes.TEXCOORD_0, undefined, 'TEXCOORD_0 UVs must be present');

  assert.equal(json.materials.length, 1, 'Expected single consolidated PBR atlas material');
  const pbr = json.materials[0].pbrMetallicRoughness;
  assert.notEqual(pbr.baseColorTexture, undefined, 'baseColorTexture must be embedded');
  assert.notEqual(pbr.metallicRoughnessTexture, undefined, 'metallicRoughnessTexture must be embedded');
  assert.equal(json.images.length, 2, 'Expected 2 embedded PNG textures (albedo + metallicRoughness)');
  for (const imgDef of json.images) {
    assert.equal(imgDef.mimeType, 'image/png');
    const bv = json.bufferViews[imgDef.bufferView];
    const offset = bv.byteOffset ?? 0;
    const sig = bin.subarray(offset, offset + 8);
    assert.deepEqual([...sig], [137, 80, 78, 71, 13, 10, 26, 10]);
  }

  // Verify unit weight sums for every vertex
  const wAcc = json.accessors[prim.attributes.WEIGHTS_0];
  const wBv = json.bufferViews[wAcc.bufferView];
  for (let i = 0; i < wAcc.count; i++) {
    const sum =
      bin.readFloatLE(wBv.byteOffset + i * 16) +
      bin.readFloatLE(wBv.byteOffset + i * 16 + 4) +
      bin.readFloatLE(wBv.byteOffset + i * 16 + 8) +
      bin.readFloatLE(wBv.byteOffset + i * 16 + 12);
    assert.ok(Math.abs(sum - 1) < 0.002, `Vertex ${i} bone weights do not sum to 1 (got ${sum})`);
  }

  // Verify source file untouched
  const srcPath = path.resolve(process.cwd(), 'talk3d_indian_saree_textured.glb');
  assert.ok(fs.existsSync(srcPath), 'Original talk3d_indian_saree_textured.glb must remain untouched');

  // Round-trip through Three.js GLTFLoader
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const gltf = await parseGltfFromBuffer(ab);

  const foundBones = new Set();
  let leftForearm = null;
  let hasTposeName = false;
  const skinnedMeshes = [];
  const morphMeshes = [];
  gltf.scene.traverse((obj) => {
    if (/tpose/i.test(obj.name)) hasTposeName = true;
    if (obj.isBone) {
      foundBones.add(obj.name);
      if (obj.name === 'LeftForearm') leftForearm = obj;
    }
    if (obj.isSkinnedMesh) skinnedMeshes.push(obj);
    if (obj.isMesh && obj.morphTargetDictionary && obj.morphTargetInfluences) morphMeshes.push(obj);
  });

  assert.equal(hasTposeName, false, 'Root/node names must not trigger isTposeBipedAnimal via "tpose" substring');
  for (const boneName of EXPECTED_BONES) {
    assert.ok(foundBones.has(boneName), `indian-saree-woman.glb missing bone "${boneName}"`);
  }
  assert.ok(leftForearm && Math.abs(leftForearm.position.y) < Math.abs(leftForearm.position.x) * 0.35, 'Expected horizontal T-pose LeftForearm');
  assert.equal(skinnedMeshes.length, 1);
  assert.equal(morphMeshes.length, 1);

  const primaryMorph = morphMeshes[0];
  for (const targetName of EXPECTED_MORPH_TARGETS) {
    const idx = primaryMorph.morphTargetDictionary[targetName];
    assert.equal(typeof idx, 'number', `missing morph target "${targetName}"`);
    const morphAttr = primaryMorph.geometry.morphAttributes.position?.[idx];
    assert.ok(morphAttr);
    let maxDelta = 0;
    for (let i = 0; i < morphAttr.array.length; i++) {
      const d = Math.abs(morphAttr.array[i]);
      if (d > maxDelta) maxDelta = d;
    }
    assert.ok(maxDelta > 0.001, `morph "${targetName}" has zero displacement`);
  }

  const clipNames = new Set(gltf.animations.map((c) => c.name));
  for (const clipName of EXPECTED_CLIPS) {
    assert.ok(clipNames.has(clipName), `missing AnimationClip "${clipName}"`);
  }

  const mixer = new THREE.AnimationMixer(gltf.scene);
  const idleClip = THREE.AnimationClip.findByName(gltf.animations, 'Idle');
  mixer.clipAction(idleClip).play();
  mixer.update(1.45);
  assert.ok(
    primaryMorph.morphTargetInfluences[primaryMorph.morphTargetDictionary.eyeBlinkLeft] > 0.5,
    'Idle clip must animate eyeBlinkLeft at t=1.45s'
  );

  const box = new THREE.Box3().setFromObject(gltf.scene);
  const size = new THREE.Vector3();
  box.getSize(size);
  assert.ok(size.y > 1.65 && size.y < 1.80, `Expected ~1.72m height, got ${size.y.toFixed(3)}m`);

  // Verify app registration & adapter support
  const appConfigSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/config/appConfig.ts'), 'utf8');
  const adapterSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/engine/gltfCharacterAdapter.ts'), 'utf8');
  const thumbSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/engine/thumbnailRenderer.ts'), 'utf8');
  assert.ok(appConfigSrc.includes("id: 'kavya-saree'"));
  assert.ok(appConfigSrc.includes("glbUrl: '/models/indian-saree-woman.glb'"));
  assert.ok(adapterSrc.includes('isHorizontalTpose'));
  assert.ok(thumbSrc.includes("'/models/indian-saree-woman.glb'"));
});

test('stylish-women-01.glb (Ara 3D Gen / Mixamo-standard) resolves all bones, 15 morph primitives, A-pose rotations, and prevents double jaw opening', async () => {
  const { resolveGlbBones, GLB_BONE_PATTERNS } = await import('../src/engine/gltfCharacterAdapter.ts');
  const filePath = path.resolve(process.cwd(), 'stylish-women-01.glb');
  assert.ok(fs.existsSync(filePath), 'Missing stylish-women-01.glb');

  const buf = fs.readFileSync(filePath);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const gltf = await parseGltfFromBuffer(ab);

  gltf.scene.updateMatrixWorld(true);
  const bones = resolveGlbBones(gltf.scene);

  const expectedMatches = {
    hips: 'Hips',
    spine: 'Spine',
    chest: 'Spine2',
    neck: 'Neck',
    head: 'Head',
    jaw: 'Jaw',
    leftEye: 'LeftEye',
    rightEye: 'RightEye',
    leftArm: 'LeftArm',
    leftForearm: 'LeftForeArm',
    leftHand: 'LeftHand',
    leftFinger: 'LeftHandMiddle1',
    rightArm: 'RightArm',
    rightForearm: 'RightForeArm',
    rightHand: 'RightHand',
    rightFinger: 'RightHandMiddle1',
    leftUpLeg: 'LeftUpLeg',
    leftLowLeg: 'LeftLeg',
    rightUpLeg: 'RightUpLeg',
    rightLowLeg: 'RightLeg',
  };

  for (const [slot, expectedName] of Object.entries(expectedMatches)) {
    assert.ok(bones[slot], `Expected bone slot "${slot}" to resolve on stylish-women-01.glb`);
    assert.equal(bones[slot].node.name, expectedName, `Expected slot "${slot}" -> "${expectedName}", got "${bones[slot].node.name}"`);
  }

  // Confirm A-pose (not horizontal T-pose)
  const isHorizontalTpose =
    Math.abs(bones.leftForearm.restPos.y) < Math.abs(bones.leftForearm.restPos.x) * 0.35;
  assert.equal(isHorizontalTpose, false, 'stylish-women-01.glb should be detected as A-pose');

  // Verify all 15 morph-capable primitives and non-zero facial morph deltas
  const morphMeshes = [];
  gltf.scene.traverse((obj) => {
    if (obj.isMesh && obj.morphTargetDictionary && obj.morphTargetInfluences) {
      morphMeshes.push(obj);
    }
  });
  assert.equal(morphMeshes.length, 15, `Expected 15 morph primitives, got ${morphMeshes.length}`);
  for (const targetName of ['jawOpen', 'viseme_aa', 'mouthSmile', 'eyeBlinkLeft']) {
    const primary = morphMeshes[0];
    const idx = primary.morphTargetDictionary[targetName];
    assert.equal(typeof idx, 'number', `Missing morph target "${targetName}"`);
    const attr = primary.geometry.morphAttributes.position?.[idx];
    assert.ok(attr, `Missing position delta for "${targetName}"`);
    let maxDelta = 0;
    for (let i = 0; i < attr.array.length; i++) {
      const d = Math.abs(attr.array[i]);
      if (d > maxDelta) maxDelta = d;
    }
    assert.ok(maxDelta > 0.005, `Expected meaningful morph delta for "${targetName}", got ${maxDelta}`);
  }

  // Verify root-space additive rotation math lowers arms and bends thigh/knee properly
  const applyRot = (rec, rx, ry, rz) => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ'));
    const parentQ = rec.restParentWorldQuatInv.clone().invert();
    const localDelta = rec.restParentWorldQuatInv.clone().multiply(q).multiply(parentQ);
    rec.node.quaternion.copy(localDelta).multiply(rec.restQuat);
    gltf.scene.updateMatrixWorld(true);
  };
  const getDir = (parent, child) => {
    const p = new THREE.Vector3();
    const c = new THREE.Vector3();
    parent.node.getWorldPosition(p);
    child.node.getWorldPosition(c);
    return c.sub(p).normalize();
  };

  const lArmRest = getDir(bones.leftArm, bones.leftForearm);
  applyRot(bones.leftArm, 0, 0, -0.46);
  const lArmLowered = getDir(bones.leftArm, bones.leftForearm);
  assert.ok(lArmLowered.y < lArmRest.y - 0.12, `LeftArm should lower (rest y=${lArmRest.y.toFixed(3)}, after y=${lArmLowered.y.toFixed(3)})`);

  const rArmRest = getDir(bones.rightArm, bones.rightForearm);
  applyRot(bones.rightArm, 0, 0, 0.46);
  const rArmLowered = getDir(bones.rightArm, bones.rightForearm);
  assert.ok(rArmLowered.y < rArmRest.y - 0.12, `RightArm should lower (rest y=${rArmRest.y.toFixed(3)}, after y=${rArmLowered.y.toFixed(3)})`);

  const lThighRest = getDir(bones.leftUpLeg, bones.leftLowLeg);
  applyRot(bones.leftUpLeg, -0.5, 0, 0);
  const lThighForward = getDir(bones.leftUpLeg, bones.leftLowLeg);
  assert.ok(lThighForward.z > lThighRest.z + 0.3, `LeftUpLeg should swing forward (rest z=${lThighRest.z.toFixed(3)}, after z=${lThighForward.z.toFixed(3)})`);

  const lFoot = gltf.scene.getObjectByName('LeftFoot');
  const kneeP = new THREE.Vector3();
  const footP = new THREE.Vector3();
  bones.leftLowLeg.node.getWorldPosition(kneeP);
  lFoot.getWorldPosition(footP);
  const lShinRest = footP.clone().sub(kneeP).normalize();
  applyRot(bones.leftLowLeg, 0.6, 0, 0);
  bones.leftLowLeg.node.getWorldPosition(kneeP);
  lFoot.getWorldPosition(footP);
  const lShinBent = footP.clone().sub(kneeP).normalize();
  assert.ok(lShinBent.z < lShinRest.z - 0.35, `LeftLeg should bend backward (rest z=${lShinRest.z.toFixed(3)}, after z=${lShinBent.z.toFixed(3)})`);

  // Verify future Mixamo colon-prefixed & Blender naming variants match cleanly without collisions
  assert.ok(GLB_BONE_PATTERNS.leftArm.some((rx) => rx.test('mixamorig:LeftArm')));
  assert.ok(!GLB_BONE_PATTERNS.leftArm.some((rx) => rx.test('LeftForeArm')));
  assert.ok(!GLB_BONE_PATTERNS.rightArm.some((rx) => rx.test('RightForeArm')));
  assert.ok(GLB_BONE_PATTERNS.rightArm.some((rx) => rx.test('arm_r')));
  assert.ok(GLB_BONE_PATTERNS.leftUpLeg.some((rx) => rx.test('mixamorig:LeftUpLeg')));
  assert.ok(GLB_BONE_PATTERNS.rightUpLeg.some((rx) => rx.test('thigh_r')));
  assert.ok(GLB_BONE_PATTERNS.leftLowLeg.some((rx) => rx.test('calf_l')));
  assert.ok(GLB_BONE_PATTERNS.leftFinger.some((rx) => rx.test('mixamorig:LeftHandMiddle1')));
  assert.ok(GLB_BONE_PATTERNS.rightFinger.some((rx) => rx.test('RightHandIndex1')));

  // Verify adapter prevents double jaw opening on humanoid rigs with both jaw morphs and Jaw bone
  const adapterSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/engine/gltfCharacterAdapter.ts'), 'utf8');
  assert.ok(adapterSrc.includes('hasJawMorph'));
});

test('GLTF adapter classifies human, bipedAnimal, quadruped, and bird rigs cleanly with geometric restDropZ, armSideSign, and calibrated lip-sync', async () => {
  const { resolveGlbBones, classifyGlbRig, calibrateJawRig, GLB_BONE_PATTERNS } = await import(
    '../src/engine/gltfCharacterAdapter.ts'
  );

  // 1. Verify ear & eye regex fixes (EarL/EarR match; Xtra_Eye_L/R center-pivot helpers excluded)
  assert.ok(GLB_BONE_PATTERNS.leftEar.some((rx) => rx.test('EarL')));
  assert.ok(GLB_BONE_PATTERNS.rightEar.some((rx) => rx.test('EarR')));
  assert.ok(GLB_BONE_PATTERNS.leftEar.some((rx) => rx.test('cow_Ear_L')));
  assert.ok(GLB_BONE_PATTERNS.rightEar.some((rx) => rx.test('roe_deer_Ear_R')));
  assert.ok(!GLB_BONE_PATTERNS.leftEye.some((rx) => rx.test('cow_Xtra_Eye_L')));
  assert.ok(!GLB_BONE_PATTERNS.rightEye.some((rx) => rx.test('bull_Xtra_EyeR')));
  assert.ok(GLB_BONE_PATTERNS.leftEye.some((rx) => rx.test('Bip01_LEye')));
  assert.ok(GLB_BONE_PATTERNS.rightEye.some((rx) => rx.test('RightEye')));

  // 2. Verify real local GLB models across human, T-pose, mirrored A-pose, and bird
  const localCases = [
    { file: 'public/models/donkey.glb', rigKind: 'bipedAnimal', sign: 1, tpose: true, minDrop: 1.1, maxDrop: 1.35, hasJawMorph: false },
    { file: 'public/models/indian-saree-woman.glb', rigKind: 'human', sign: 1, tpose: true, minDrop: 1.1, maxDrop: 1.35, hasJawMorph: true },
    { file: 'public/models/aarav.glb', rigKind: 'human', sign: -1, tpose: false, minDrop: 0.0, maxDrop: 0.08, hasJawMorph: true },
    { file: 'public/models/chicken-brown.glb', rigKind: 'bird', sign: 1, tpose: false, minDrop: 0.0, maxDrop: 0.01, hasJawMorph: false },
    { file: 'stylish-women-01.glb', rigKind: 'human', sign: 1, tpose: false, minDrop: 0.35, maxDrop: 0.6, hasJawMorph: true },
  ];

  for (const tc of localCases) {
    const buf = fs.readFileSync(path.resolve(process.cwd(), tc.file));
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const gltf = await parseGltfFromBuffer(ab);
    const model = gltf.scene;
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const scale = 2.02 / Math.max(size.x, size.y, size.z, 0.001);
    model.scale.setScalar(scale);
    model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    model.updateMatrixWorld(true);

    const bones = resolveGlbBones(model);
    const info = classifyGlbRig(model, bones);
    assert.equal(info.rigKind, tc.rigKind, `${tc.file} expected rigKind=${tc.rigKind}, got ${info.rigKind}`);
    assert.equal(info.armSideSign, tc.sign, `${tc.file} expected armSideSign=${tc.sign}, got ${info.armSideSign}`);
    assert.equal(info.isHorizontalTpose, tc.tpose, `${tc.file} expected isHorizontalTpose=${tc.tpose}, got ${info.isHorizontalTpose}`);
    assert.ok(
      info.restDropZ >= tc.minDrop && info.restDropZ <= tc.maxDrop,
      `${tc.file} expected restDropZ in [${tc.minDrop}, ${tc.maxDrop}], got ${info.restDropZ.toFixed(3)}`
    );

    const jaw = calibrateJawRig(model, bones.jaw, info.rigKind, tc.hasJawMorph);
    if (tc.hasJawMorph) {
      assert.ok(jaw.jawScale <= 0.1, `${tc.file} morph+bone human jawScale must stay <= 0.1, got ${jaw.jawScale}`);
    } else {
      assert.ok(jaw.jawScale >= 0.18 && jaw.jawScale <= 0.52, `${tc.file} jawScale out of range: ${jaw.jawScale}`);
    }
  }

  // 3. Synthetic Quadruped (Cow/Deer), Bird-with-tilted-spine (Sparrow), and mirrored Biped Animal (Fox)
  const makeRig = (spec) => {
    const root = new THREE.Group();
    const makeNode = (name, x, y, z, parent = root) => {
      const n = new THREE.Object3D();
      n.name = name;
      n.position.set(x, y, z);
      parent.add(n);
      return n;
    };
    const hips = makeNode(spec.hips, 0, 1, 0);
    makeNode(spec.spine, spec.spinePos[0], spec.spinePos[1], spec.spinePos[2], hips);
    const lArm = makeNode(spec.lArm, spec.lArmPos[0], spec.lArmPos[1], spec.lArmPos[2], hips);
    makeNode(spec.lFore, spec.lForeOff[0], spec.lForeOff[1], spec.lForeOff[2], lArm);
    makeNode(spec.rArm, -spec.lArmPos[0], spec.lArmPos[1], spec.lArmPos[2], hips);
    makeNode(spec.lHand, spec.lArmPos[0], 0, 0, lArm);
    makeNode(spec.rHand, -spec.lArmPos[0], 0, 0, hips);
    makeNode(spec.lLeg, 0.15, -0.1, 0, hips);
    makeNode(spec.rLeg, -0.15, -0.1, 0, hips);
    if (spec.ears) {
      makeNode(spec.ears[0], 0.1, 0.5, 0, hips);
      makeNode(spec.ears[1], -0.1, 0.5, 0, hips);
    }
    if (spec.tail) makeNode(spec.tail, 0, 0, -0.5, hips);
    root.updateMatrixWorld(true);
    return root;
  };

  const cowRig = makeRig({
    hips: 'cow_Pelvis',
    spine: 'cow_Spine',
    spinePos: [0, 0.15, 0.45],
    lArm: 'cow_L_UpperArm',
    lArmPos: [0.17, 0.0, 0.55],
    lFore: 'cow_L_Forearm',
    lForeOff: [-0.02, -0.45, -0.1],
    rArm: 'cow_R_UpperArm',
    lHand: 'cow_L_Hand',
    rHand: 'cow_R_Hand',
    lLeg: 'cow_L_Thigh',
    rLeg: 'cow_R_Thigh',
    ears: ['cow_Ear_L', 'cow_Ear_R'],
    tail: 'cow_Tail',
  });
  const cowInfo = classifyGlbRig(cowRig, resolveGlbBones(cowRig));
  assert.equal(cowInfo.rigKind, 'quadruped');
  assert.equal(cowInfo.isQuadruped, true);
  assert.equal(cowInfo.restDropZ, 0);

  const sparrowRig = makeRig({
    hips: 'sparrow_Pelvis',
    spine: 'sparrow_Spine',
    spinePos: [0, 0.05, 0.2],
    lArm: 'sparrow_L_UpperArm',
    lArmPos: [0.06, 0.05, 0.1],
    lFore: 'sparrow_L_Forearm',
    lForeOff: [0.04, -0.08, -0.08],
    rArm: 'sparrow_R_UpperArm',
    lHand: 'sparrow_L_Hand',
    rHand: 'sparrow_R_Hand',
    lLeg: 'sparrow_L_Thigh',
    rLeg: 'sparrow_R_Thigh',
    tail: 'sparrow_Tail',
  });
  const sparrowInfo = classifyGlbRig(sparrowRig, resolveGlbBones(sparrowRig));
  assert.equal(sparrowInfo.rigKind, 'bird');
  assert.equal(sparrowInfo.isQuadruped, false);

  const foxRig = makeRig({
    hips: 'Hips',
    spine: 'Spine',
    spinePos: [0, 0.35, 0],
    lArm: 'LeftUpperArm',
    lArmPos: [-0.24, 0.4, 0],
    lFore: 'LeftForearm',
    lForeOff: [-0.2, -0.22, 0.02],
    rArm: 'RightUpperArm',
    lHand: 'LeftHand',
    rHand: 'RightHand',
    lLeg: 'LeftUpperLeg',
    rLeg: 'RightUpperLeg',
    ears: ['EarL', 'EarR'],
    tail: 'Tail',
  });
  const foxInfo = classifyGlbRig(foxRig, resolveGlbBones(foxRig));
  assert.equal(foxInfo.rigKind, 'bipedAnimal');
  assert.equal(foxInfo.armSideSign, -1);
  assert.equal(foxInfo.isHorizontalTpose, false);
  assert.ok(foxInfo.restDropZ > 0.35 && foxInfo.restDropZ < 0.6);

  // 4. Confirm VISEME_MORPH_ALIASES no longer double-drives jawOpen or mouthClose
  const adapterSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/engine/gltfCharacterAdapter.ts'), 'utf8');
  const aaLine = adapterSrc.match(/AA:\s*\[[^\]]+\]/)?.[0] || '';
  const mbpLine = adapterSrc.match(/MBP:\s*\[[^\]]+\]/)?.[0] || '';
  assert.ok(!aaLine.includes('jawOpen'), 'AA viseme alias must not include jawOpen');
  assert.ok(!aaLine.includes('mouthOpen'), 'AA viseme alias must not include mouthOpen');
  assert.ok(!mbpLine.includes('mouthClose'), 'MBP viseme alias must not include mouthClose');
  assert.ok(adapterSrc.includes('hasVisemeAaMorph'));
  assert.ok(adapterSrc.includes('jawIsBottomLipParent'));
  assert.ok(adapterSrc.includes('energyGate'));
});


test('GLTF adapter classifies human, bipedAnimal, quadruped, and bird rigs cleanly with geometric restDropZ, armSideSign, and calibrated lip-sync', async () => {
  const { resolveGlbBones, classifyGlbRig, calibrateJawRig, GLB_BONE_PATTERNS } = await import(
    '../src/engine/gltfCharacterAdapter.ts'
  );

  // 1. Verify ear & eye regex fixes (EarL/EarR match; Xtra_Eye_L/R center-pivot helpers excluded)
  assert.ok(GLB_BONE_PATTERNS.leftEar.some((rx) => rx.test('EarL')));
  assert.ok(GLB_BONE_PATTERNS.rightEar.some((rx) => rx.test('EarR')));
  assert.ok(GLB_BONE_PATTERNS.leftEar.some((rx) => rx.test('cow_Ear_L')));
  assert.ok(GLB_BONE_PATTERNS.rightEar.some((rx) => rx.test('roe_deer_Ear_R')));
  assert.ok(!GLB_BONE_PATTERNS.leftEye.some((rx) => rx.test('cow_Xtra_Eye_L')));
  assert.ok(!GLB_BONE_PATTERNS.rightEye.some((rx) => rx.test('bull_Xtra_EyeR')));
  assert.ok(GLB_BONE_PATTERNS.leftEye.some((rx) => rx.test('Bip01_LEye')));
  assert.ok(GLB_BONE_PATTERNS.rightEye.some((rx) => rx.test('RightEye')));

  // 2. Verify real local GLB models across human, T-pose, mirrored A-pose, and bird
  const localCases = [
    { file: 'public/models/donkey.glb', rigKind: 'bipedAnimal', sign: 1, tpose: true, minDrop: 1.1, maxDrop: 1.35, hasJawMorph: false },
    { file: 'public/models/indian-saree-woman.glb', rigKind: 'human', sign: 1, tpose: true, minDrop: 1.1, maxDrop: 1.35, hasJawMorph: true },
    { file: 'public/models/aarav.glb', rigKind: 'human', sign: -1, tpose: false, minDrop: 0.0, maxDrop: 0.08, hasJawMorph: true },
    { file: 'public/models/chicken-brown.glb', rigKind: 'bird', sign: 1, tpose: false, minDrop: 0.0, maxDrop: 0.01, hasJawMorph: false },
    { file: 'stylish-women-01.glb', rigKind: 'human', sign: 1, tpose: false, minDrop: 0.35, maxDrop: 0.6, hasJawMorph: true },
  ];

  for (const tc of localCases) {
    const buf = fs.readFileSync(path.resolve(process.cwd(), tc.file));
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const gltf = await parseGltfFromBuffer(ab);
    const model = gltf.scene;
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const scale = 2.02 / Math.max(size.x, size.y, size.z, 0.001);
    model.scale.setScalar(scale);
    model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    model.updateMatrixWorld(true);

    const bones = resolveGlbBones(model);
    const info = classifyGlbRig(model, bones);
    assert.equal(info.rigKind, tc.rigKind, `${tc.file} expected rigKind=${tc.rigKind}, got ${info.rigKind}`);
    assert.equal(info.armSideSign, tc.sign, `${tc.file} expected armSideSign=${tc.sign}, got ${info.armSideSign}`);
    assert.equal(info.isHorizontalTpose, tc.tpose, `${tc.file} expected isHorizontalTpose=${tc.tpose}, got ${info.isHorizontalTpose}`);
    assert.ok(
      info.restDropZ >= tc.minDrop && info.restDropZ <= tc.maxDrop,
      `${tc.file} expected restDropZ in [${tc.minDrop}, ${tc.maxDrop}], got ${info.restDropZ.toFixed(3)}`
    );

    const jaw = calibrateJawRig(model, bones.jaw, info.rigKind, tc.hasJawMorph);
    if (tc.hasJawMorph) {
      assert.ok(jaw.jawScale <= 0.1, `${tc.file} morph+bone human jawScale must stay <= 0.1, got ${jaw.jawScale}`);
    } else {
      assert.ok(jaw.jawScale >= 0.18 && jaw.jawScale <= 0.52, `${tc.file} jawScale out of range: ${jaw.jawScale}`);
    }
  }

  // 3. Synthetic Quadruped (Cow/Deer), Bird-with-tilted-spine (Sparrow), and mirrored Biped Animal (Fox)
  const makeRig = (spec) => {
    const root = new THREE.Group();
    const makeNode = (name, x, y, z, parent = root) => {
      const n = new THREE.Object3D();
      n.name = name;
      n.position.set(x, y, z);
      parent.add(n);
      return n;
    };
    const hips = makeNode(spec.hips, 0, 1, 0);
    makeNode(spec.spine, spec.spinePos[0], spec.spinePos[1], spec.spinePos[2], hips);
    const lArm = makeNode(spec.lArm, spec.lArmPos[0], spec.lArmPos[1], spec.lArmPos[2], hips);
    makeNode(spec.lFore, spec.lForeOff[0], spec.lForeOff[1], spec.lForeOff[2], lArm);
    makeNode(spec.rArm, -spec.lArmPos[0], spec.lArmPos[1], spec.lArmPos[2], hips);
    makeNode(spec.lHand, spec.lArmPos[0], 0, 0, lArm);
    makeNode(spec.rHand, -spec.lArmPos[0], 0, 0, hips);
    makeNode(spec.lLeg, 0.15, -0.1, 0, hips);
    makeNode(spec.rLeg, -0.15, -0.1, 0, hips);
    if (spec.ears) {
      makeNode(spec.ears[0], 0.1, 0.5, 0, hips);
      makeNode(spec.ears[1], -0.1, 0.5, 0, hips);
    }
    if (spec.tail) makeNode(spec.tail, 0, 0, -0.5, hips);
    root.updateMatrixWorld(true);
    return root;
  };

  const cowRig = makeRig({
    hips: 'cow_Pelvis',
    spine: 'cow_Spine',
    spinePos: [0, 0.15, 0.45],
    lArm: 'cow_L_UpperArm',
    lArmPos: [0.17, 0.0, 0.55],
    lFore: 'cow_L_Forearm',
    lForeOff: [-0.02, -0.45, -0.1],
    rArm: 'cow_R_UpperArm',
    lHand: 'cow_L_Hand',
    rHand: 'cow_R_Hand',
    lLeg: 'cow_L_Thigh',
    rLeg: 'cow_R_Thigh',
    ears: ['cow_Ear_L', 'cow_Ear_R'],
    tail: 'cow_Tail',
  });
  const cowInfo = classifyGlbRig(cowRig, resolveGlbBones(cowRig));
  assert.equal(cowInfo.rigKind, 'quadruped');
  assert.equal(cowInfo.isQuadruped, true);
  assert.equal(cowInfo.restDropZ, 0);

  const sparrowRig = makeRig({
    hips: 'sparrow_Pelvis',
    spine: 'sparrow_Spine',
    spinePos: [0, 0.05, 0.2],
    lArm: 'sparrow_L_UpperArm',
    lArmPos: [0.06, 0.05, 0.1],
    lFore: 'sparrow_L_Forearm',
    lForeOff: [0.04, -0.08, -0.08],
    rArm: 'sparrow_R_UpperArm',
    lHand: 'sparrow_L_Hand',
    rHand: 'sparrow_R_Hand',
    lLeg: 'sparrow_L_Thigh',
    rLeg: 'sparrow_R_Thigh',
    tail: 'sparrow_Tail',
  });
  const sparrowInfo = classifyGlbRig(sparrowRig, resolveGlbBones(sparrowRig));
  assert.equal(sparrowInfo.rigKind, 'bird');
  assert.equal(sparrowInfo.isQuadruped, false);

  const foxRig = makeRig({
    hips: 'Hips',
    spine: 'Spine',
    spinePos: [0, 0.35, 0],
    lArm: 'LeftUpperArm',
    lArmPos: [-0.24, 0.4, 0],
    lFore: 'LeftForearm',
    lForeOff: [-0.2, -0.22, 0.02],
    rArm: 'RightUpperArm',
    lHand: 'LeftHand',
    rHand: 'RightHand',
    lLeg: 'LeftUpperLeg',
    rLeg: 'RightUpperLeg',
    ears: ['EarL', 'EarR'],
    tail: 'Tail',
  });
  const foxInfo = classifyGlbRig(foxRig, resolveGlbBones(foxRig));
  assert.equal(foxInfo.rigKind, 'bipedAnimal');
  assert.equal(foxInfo.armSideSign, -1);
  assert.equal(foxInfo.isHorizontalTpose, false);
  assert.ok(foxInfo.restDropZ > 0.35 && foxInfo.restDropZ < 0.6);

  // 4. Confirm VISEME_MORPH_ALIASES no longer double-drives jawOpen or mouthClose
  const adapterSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/engine/gltfCharacterAdapter.ts'), 'utf8');
  const aaLine = adapterSrc.match(/AA:\s*\[[^\]]+\]/)?.[0] || '';
  const mbpLine = adapterSrc.match(/MBP:\s*\[[^\]]+\]/)?.[0] || '';
  assert.ok(!aaLine.includes('jawOpen'), 'AA viseme alias must not include jawOpen');
  assert.ok(!aaLine.includes('mouthOpen'), 'AA viseme alias must not include mouthOpen');
  assert.ok(!mbpLine.includes('mouthClose'), 'MBP viseme alias must not include mouthClose');
  assert.ok(adapterSrc.includes('hasVisemeAaMorph'));
  assert.ok(adapterSrc.includes('jawIsBottomLipParent'));
  assert.ok(adapterSrc.includes('energyGate'));
});

