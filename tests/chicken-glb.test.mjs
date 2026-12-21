import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { resolveGlbBones } from '../src/engine/gltfCharacterAdapter.ts';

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
  if (typeof globalThis.createImageBitmap === 'undefined') {
    globalThis.createImageBitmap = async () => ({ width: 256, height: 256, close() {} });
  }
}

installNodeLoaderShims();

function parseGlbHeaderJson(buf) {
  assert.ok(buf.byteLength > 20, 'GLB buffer too small');
  assert.equal(buf.subarray(0, 4).toString('ascii'), 'glTF');
  assert.equal(buf.readUInt32LE(4), 2);
  assert.equal(buf.readUInt32LE(8), buf.byteLength);

  const jsonLen = buf.readUInt32LE(12);
  assert.equal(buf.subarray(16, 20).toString('ascii'), 'JSON');
  return JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
}

test('chicken-brown.glb is valid Meshopt glTF 2.0 with MIT credit and WebP PBR textures', async () => {
  const filePath = path.resolve(process.cwd(), 'public/models/chicken-brown.glb');
  assert.ok(fs.existsSync(filePath), `Missing model file: ${filePath}`);

  const buf = fs.readFileSync(filePath);
  assert.ok(buf.byteLength > 100_000, 'Expected full textured chicken GLB');

  const json = parseGlbHeaderJson(buf);
  assert.match(String(json.asset?.copyright ?? ''), /Microsoft/i);
  assert.ok(json.extensionsRequired?.includes('EXT_meshopt_compression'));
  assert.ok(json.extensionsRequired?.includes('EXT_texture_webp'));
  assert.ok(json.extensionsRequired?.includes('KHR_mesh_quantization'));
  assert.ok(Array.isArray(json.images) && json.images.length >= 2, 'Expected color + normal WebP textures');
  assert.ok(json.images.every((img) => img.mimeType === 'image/webp'));
  assert.equal(json.skins?.[0]?.joints?.length, 28);
});

test('resolveGlbBones maps all chicken Bip01 bones and verifies +Z facing orientation', async () => {
  await MeshoptDecoder.ready;
  const buf = fs.readFileSync(path.resolve(process.cwd(), 'public/models/chicken-brown.glb'));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await new Promise((resolve, reject) => loader.parse(ab, '', resolve, reject));
  gltf.scene.updateMatrixWorld(true);

  const bones = resolveGlbBones(gltf.scene);
  assert.equal(bones.hips?.node.name, 'chicken_Pelvis');
  assert.equal(bones.spine?.node.name, 'chicken_Spine');
  assert.equal(bones.neck?.node.name, 'chicken_Neck');
  assert.equal(bones.neck2?.node.name, 'chicken_Neck2');
  assert.equal(bones.head?.node.name, 'chicken_Head');
  assert.equal(bones.jaw?.node.name, 'chicken_Mouth');
  assert.equal(bones.tail?.node.name, 'chicken_Tail');
  assert.equal(bones.leftArm?.node.name, 'chicken_L_UpperArm');
  assert.equal(bones.rightArm?.node.name, 'chicken_R_UpperArm');
  assert.equal(bones.leftForearm?.node.name, 'chicken_L_Forearm');
  assert.equal(bones.rightForearm?.node.name, 'chicken_R_Forearm');
  assert.equal(bones.leftUpLeg?.node.name, 'chicken_L_Thigh');
  assert.equal(bones.rightUpLeg?.node.name, 'chicken_R_Thigh');
  assert.equal(bones.leftLowLeg?.node.name, 'chicken_L_Calf');
  assert.equal(bones.rightLowLeg?.node.name, 'chicken_R_Calf');

  // Verify facing (+Z forward, +X left, feet near y = 0)
  const headPos = new THREE.Vector3();
  const mouthPos = new THREE.Vector3();
  const tailPos = new THREE.Vector3();
  const leftLegPos = new THREE.Vector3();
  bones.head.node.getWorldPosition(headPos);
  bones.jaw.node.getWorldPosition(mouthPos);
  bones.tail.node.getWorldPosition(tailPos);
  bones.leftUpLeg.node.getWorldPosition(leftLegPos);

  assert.ok(mouthPos.z > headPos.z, 'Beak/mouth should face forward (+Z)');
  assert.ok(headPos.z > tailPos.z, 'Head should be forward of tail (+Z)');
  assert.ok(leftLegPos.x > 0, 'Left thigh should be on +X side when facing +Z');

  // Ensure root-space vertical hop maps into Bip01 hips parent space accurately
  const invModelScale = 1 / (2.02 / 0.4313);
  const deltaWorld = new THREE.Vector3(0, 0.25 * invModelScale, 0);
  const localDelta = deltaWorld.clone().applyQuaternion(bones.hips.restParentWorldQuatInv);
  const restWorldPos = new THREE.Vector3();
  bones.hips.node.getWorldPosition(restWorldPos);
  bones.hips.node.position.copy(bones.hips.restPos).add(localDelta);
  gltf.scene.updateMatrixWorld(true);
  const movedWorldPos = new THREE.Vector3();
  bones.hips.node.getWorldPosition(movedWorldPos);
  assert.ok(
    Math.abs(movedWorldPos.y - restWorldPos.y - deltaWorld.y) < 0.001,
    'Root-space hip offset must move hips vertically along world +Y'
  );
  assert.ok(
    Math.abs(movedWorldPos.x - restWorldPos.x) < 0.001 &&
      Math.abs(movedWorldPos.z - restWorldPos.z) < 0.001,
    'Root-space vertical hip offset must not drift sideways on Bip01 rigs'
  );
});

test('appConfig wires chicken-brown.glb to rani-hen and gltfCharacterAdapter enables MeshoptDecoder', () => {
  const appConfigSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/config/appConfig.ts'), 'utf8');
  const adapterSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/engine/gltfCharacterAdapter.ts'), 'utf8');
  const stageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/TalkingStage3D.tsx'), 'utf8');

  assert.ok(appConfigSrc.includes("id: 'rani-hen'"));
  assert.ok(appConfigSrc.includes("glbUrl: '/models/chicken-brown.glb'"));
  assert.ok(adapterSrc.includes('loader.setMeshoptDecoder(MeshoptDecoder)'));
  assert.ok(adapterSrc.includes('createUniversalReactionVfx(vfxAnchor'));
  assert.ok(adapterSrc.includes('reactionVfx.update('));
  assert.ok(stageSrc.includes('const glbSource = customGlbUrl ?? character.glbUrl'));
});

test('walk and run lift knee during forward swing (no backward moonwalk)', async () => {
  const { updateActionPose, createActionSmoother } = await import('../src/engine/actionAnimator.ts');

  for (const [action, freq] of [['walk', 5.4], ['run', 9.2]]) {
    const tSwingForward = Math.PI / freq; // cos = -1, d(hipX)/dt < 0 (swinging +back -> -front)
    const tPushBack = 0.001; // cos ≈ +1, d(hipX)/dt > 0 (planted foot pushing body forward)

    const s1 = createActionSmoother();
    let swingPose;
    for (let i = 0; i < 40; i++) swingPose = updateActionPose(s1, action, tSwingForward, 0.5, 0.05);

    const s2 = createActionSmoother();
    let stancePose;
    for (let i = 0; i < 40; i++) stancePose = updateActionPose(s2, action, tPushBack, 0.5, 0.05);

    assert.ok(
      swingPose.leftKneeX > stancePose.leftKneeX + 0.4,
      `${action}: left knee must bend HIGH during forward swing (${swingPose.leftKneeX}) vs stance (${stancePose.leftKneeX})`
    );
    assert.ok(
      stancePose.rightKneeX > swingPose.rightKneeX + 0.4,
      `${action}: right knee must mirror left knee cleanly`
    );
  }
});

test('computeGlbReactionPose drives distinct finite poses for all 10 reactions', async () => {
  const { computeGlbReactionPose } = await import('../src/engine/gltfCharacterAdapter.ts');
  const reactions = [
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

  const snapshots = new Map();
  for (const rx of reactions) {
    const pose = computeGlbReactionPose(rx, 1.25, 0.65, rx === 'shocked' ? 0.8 : 0);
    for (const [k, v] of Object.entries(pose)) {
      assert.ok(Number.isFinite(v), `${rx}.${k} must be finite`);
    }
    const mag =
      Math.abs(pose.headX) +
      Math.abs(pose.headY) +
      Math.abs(pose.headZ) +
      Math.abs(pose.wingFlapAdd) +
      Math.abs(pose.jawBonus) +
      Math.abs(pose.tailPitch);
    assert.ok(mag > 0.15, `${rx} must produce noticeable movement`);
    snapshots.set(rx, JSON.stringify(pose));
  }

  assert.equal(new Set(snapshots.values()).size, reactions.length, 'All 10 reactions must be distinct');
  assert.ok(computeGlbReactionPose('sad', 1, 0, 0).headX > 0.15, 'sad should droop head down');
  assert.ok(computeGlbReactionPose('laughing', 1.1, 0.5, 0).wingFlapAdd > 0.2, 'laughing should flap wings');
  assert.ok(computeGlbReactionPose('shocked', 1, 0, 1).wingFlapAdd > 0.7, 'shocked should flare wings wide');
});
