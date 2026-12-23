import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildGeneratedCharacter } from '../src/engine/characterGenerator/characterFactory.ts';
import { createDefaultCharacterSpec } from '../src/engine/characterGenerator/types.ts';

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

test('Character Customizer supports independent tops, bottoms, jeans zip, glasses, stackable jewelry & female fit sliders', () => {
  const baseSpec = createDefaultCharacterSpec('human');

  // 1. Male with Jeans (zip) + T-Shirt + Aviator glasses + Watch
  const maleSpec = {
    ...baseSpec,
    id: 'cust-male-test',
    gender: 'male',
    outfitStyle: 'tshirt',
    outfitColor: '#10B981',
    bottomStyle: 'jeans',
    bottomColor: '#2B4266',
    shoeStyle: 'boots',
    shoeColor: '#451A03',
    glassesStyle: 'aviator',
    glassesColor: '#D4AF37',
    showWatch: true,
    chestSize: 1.15,
    waistSize: 0.92,
  };
  const maleRig = buildGeneratedCharacter(maleSpec, undefined, true);
  assert.ok(maleRig.root.getObjectByName('Jeans_FlyPlacket'), 'Expected jeans front fly placket');
  assert.ok(maleRig.root.getObjectByName('Jeans_ZipperTrack'), 'Expected jeans metallic zipper track');
  assert.ok(maleRig.root.getObjectByName('Jeans_Button'), 'Expected jeans brass button');
  assert.ok(maleRig.root.getObjectByName('Accessory_WatchBand'), 'Expected wrist watch');
  maleRig.dispose();

  // 2. Female small chest vs larger chest slider changes real 3D torso mesh bounds cleanly
  const femaleSmall = buildGeneratedCharacter(
    {
      ...baseSpec,
      id: 'cust-fem-small',
      gender: 'female',
      outfitStyle: 'croptop',
      outfitColor: '#F43F5E',
      bottomStyle: 'lehenga',
      bottomColor: '#DB2777',
      shoeStyle: 'heels',
      glassesStyle: 'sunglasses',
      showEarrings: true,
      showNecklace: true,
      showBindi: true,
      headwear: 'dupatta',
      chestSize: 0.78,
      waistSize: 0.85,
      hipSize: 0.92,
    },
    undefined,
    true
  );
  const femaleFull = buildGeneratedCharacter(
    {
      ...baseSpec,
      id: 'cust-fem-full',
      gender: 'female',
      outfitStyle: 'croptop',
      outfitColor: '#F43F5E',
      bottomStyle: 'lehenga',
      bottomColor: '#DB2777',
      shoeStyle: 'heels',
      glassesStyle: 'sunglasses',
      showEarrings: true,
      showNecklace: true,
      showBindi: true,
      headwear: 'dupatta',
      chestSize: 1.4,
      waistSize: 0.85,
      hipSize: 1.25,
    },
    undefined,
    true
  );

  assert.ok(femaleFull.root.getObjectByName('Outfit_CropTop'), 'Expected separate crop top mesh');
  assert.ok(femaleFull.root.getObjectByName('Outfit_Skirt'), 'Expected lehenga skirt mesh');
  assert.ok(femaleFull.root.getObjectByName('Outfit_ZariBorder'), 'Expected lehenga zari border');

  const smallTorso = femaleSmall.root.getObjectByName('Character_Torso_Skinned');
  const fullTorso = femaleFull.root.getObjectByName('Character_Torso_Skinned');
  assert.ok(smallTorso instanceof THREE.SkinnedMesh);
  assert.ok(fullTorso instanceof THREE.SkinnedMesh);
  smallTorso.geometry.computeBoundingBox();
  fullTorso.geometry.computeBoundingBox();
  const smallZ = smallTorso.geometry.boundingBox.max.z;
  const fullZ = fullTorso.geometry.boundingBox.max.z;
  assert.ok(
    fullZ > smallZ + 0.015,
    `Expected chestSize slider to visibly reshape female torso depth (small=${smallZ.toFixed(4)}, full=${fullZ.toFixed(4)})`
  );
  assert.ok(
    fullTorso.geometry.boundingBox.max.x > smallTorso.geometry.boundingBox.max.x + 0.01,
    'Expected hipSize slider to widen lower torso width'
  );

  femaleSmall.dispose();
  femaleFull.dispose();
});

test('applyAppearanceOverride syncs customizer edits into newly created generatedSpec characters', async () => {
  const { applyAppearanceOverride, getCharacterAppearanceKey } = await import('../src/config/appConfig.ts');
  const { generatedSpecToCharacterConfig } = await import('../src/engine/characterGenerator/characterStore.ts');
  const baseSpec = {
    ...createDefaultCharacterSpec('human'),
    id: 'cust-gen-sync',
    gender: 'female',
    outfitStyle: 'croptop',
    bottomStyle: 'jeans',
  };
  const baseChar = generatedSpecToCharacterConfig(baseSpec);
  const editedChar = applyAppearanceOverride(baseChar, {
    outfitColor: '#EC4899',
    bottomColor: '#111827',
    shoeColor: '#F59E0B',
    glassesStyle: 'sunglasses',
    headwear: 'crown',
    showEarrings: true,
    showNecklace: true,
    showBindi: true,
    chestSize: 1.32,
    waistSize: 0.85,
    hipSize: 1.18,
    heightScale: 1.06,
  });

  assert.equal(editedChar.generatedSpec?.outfitColor, '#EC4899');
  assert.equal(editedChar.generatedSpec?.bottomColor, '#111827');
  assert.equal(editedChar.generatedSpec?.shoeColor, '#F59E0B');
  assert.equal(editedChar.generatedSpec?.glassesStyle, 'sunglasses');
  assert.equal(editedChar.generatedSpec?.headwear, 'crown');
  assert.equal(editedChar.generatedSpec?.showEarrings, true);
  assert.equal(editedChar.generatedSpec?.showNecklace, true);
  assert.equal(editedChar.generatedSpec?.showBindi, true);
  assert.equal(editedChar.generatedSpec?.chestSize, 1.32);
  assert.equal(editedChar.generatedSpec?.waistSize, 0.85);
  assert.equal(editedChar.generatedSpec?.hipSize, 1.18);
  assert.equal(editedChar.generatedSpec?.heightScale, 1.06);
  assert.notEqual(getCharacterAppearanceKey(baseChar), getCharacterAppearanceKey(editedChar));
});
