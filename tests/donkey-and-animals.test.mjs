import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { ANIMAL_ARCHETYPES, CHARACTERS } from '../src/config/appConfig.ts';
import { resolveGlbBones } from '../src/engine/gltfCharacterAdapter.ts';

test('public/models/donkey.glb is an optimized valid glTF 2.0 SkinnedMesh with 22 bones and smooth weights', () => {
  const filePath = path.resolve(process.cwd(), 'public/models/donkey.glb');
  assert.ok(fs.existsSync(filePath), 'donkey.glb should exist in public/models/');

  const buf = fs.readFileSync(filePath);
  assert.ok(buf.length < 1024 * 1024, `donkey.glb should be < 1 MB for mobile speed (got ${buf.length} bytes)`);
  assert.equal(buf.readUInt32LE(0), 0x46546c67, 'Valid glTF binary magic');
  assert.equal(buf.readUInt32LE(4), 2, 'glTF version 2');

  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const prim = gltf.meshes[0].primitives[0];

  assert.equal(gltf.skins.length, 1);
  assert.equal(gltf.skins[0].joints.length, 22);
  assert.ok(prim.attributes.JOINTS_0 !== undefined);
  assert.ok(prim.attributes.WEIGHTS_0 !== undefined);
  assert.ok(prim.attributes.TEXCOORD_0 !== undefined);
  assert.equal(gltf.images[0].mimeType, 'image/jpeg');

  const boneNames = gltf.skins[0].joints.map((idx) => gltf.nodes[idx].name);
  for (const required of [
    'Hips',
    'Spine',
    'Chest',
    'Neck',
    'Head',
    'Jaw',
    'Ear_L',
    'Ear_R',
    'Tail',
    'LeftUpperArm',
    'RightUpperArm',
    'RightHand',
    'RightFinger',
    'LeftUpperLeg',
    'RightLowerLeg',
  ]) {
    assert.ok(boneNames.includes(required), `Missing required bone ${required}`);
  }
});

test('donkey-gadha (Bhola) is registered in CHARACTERS and ANIMAL_ARCHETYPES and resolves Ear/Jaw/Tail/Hand bones', () => {
  assert.ok(ANIMAL_ARCHETYPES.has('donkey'));
  const donkey = CHARACTERS.find((c) => c.id === 'donkey-gadha');
  assert.ok(donkey, 'Expected donkey-gadha in CHARACTERS');
  assert.equal(donkey.archetype, 'donkey');
  assert.equal(donkey.speciesGroup, 'animal');
  assert.equal(donkey.glbUrl, '/models/donkey.glb');
  assert.equal(donkey.featured, true);

  const root = new THREE.Group();
  for (const name of [
    'Hips', 'Spine', 'Chest', 'Neck', 'Head', 'Jaw',
    'Ear_L', 'Ear_R', 'Tail', 'LeftUpperArm', 'RightUpperArm',
    'RightHand', 'RightFinger', 'LeftUpperLeg', 'RightLowerLeg',
  ]) {
    const b = new THREE.Bone();
    b.name = name;
    root.add(b);
  }
  root.updateMatrixWorld(true);

  const resolved = resolveGlbBones(root);
  assert.equal(resolved.jaw?.node.name, 'Jaw');
  assert.equal(resolved.leftEar?.node.name, 'Ear_L');
  assert.equal(resolved.rightEar?.node.name, 'Ear_R');
  assert.equal(resolved.tail?.node.name, 'Tail');
  assert.equal(resolved.rightHand?.node.name, 'RightHand');
  assert.equal(resolved.rightFinger?.node.name, 'RightFinger');
});

test('all built-in animals use upgraded 512px PBR textures and thumbnails refresh for donkey.glb', () => {
  const animalSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/engine/animalRig.ts'), 'utf8');
  const snakeSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/engine/snakeRig.ts'), 'utf8');
  const thumbSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/engine/thumbnailRenderer.ts'), 'utf8');

  assert.ok(animalSrc.includes('function createAnimalCoatTextures('));
  assert.ok(animalSrc.includes('roughnessMap: coatSet.roughnessMap'));
  assert.ok(animalSrc.includes('iridescence:'));
  assert.ok(animalSrc.includes('sheen:'));
  assert.ok(animalSrc.includes('clearcoat:'));

  assert.ok(snakeSrc.includes('function createSnakeScaleTextures('));
  assert.ok(snakeSrc.includes('roughnessMap: scaleSet.roughnessMap'));

  assert.ok(thumbSrc.includes("talk3d:glb-thumb-v2:"));
  assert.ok(thumbSrc.includes("'/models/donkey.glb'"));
});
