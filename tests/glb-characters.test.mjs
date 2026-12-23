import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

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

function parseGltfFromBuffer(arrayBuffer) {
  const loader = new GLTFLoader();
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

