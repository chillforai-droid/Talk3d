import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createDefaultCharacterSpec } from '../src/engine/characterGenerator/types.ts';
import { generatedSpecToCharacterConfig } from '../src/engine/characterGenerator/characterStore.ts';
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
    font: '12px sans-serif',
    textAlign: 'center',
    textBaseline: 'middle',
    fillRect() {},
    strokeRect() {},
    clearRect() {},
    fillText() {},
    strokeText() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    arc() {},
    ellipse() {},
    roundRect() {},
    rect() {},
    fill() {},
    stroke() {},
    clip() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    setLineDash() {},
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

test('New Hero-chassis custom characters use Veer (male), Meera Indian Hero (female), and Bobo Panda (animal) with full live customizations', () => {
  // 1. Male Hero custom character -> Veer chassis
  const maleCfg = generatedSpecToCharacterConfig({
    ...createDefaultCharacterSpec('human'),
    id: 'hero-male-test',
    chassis: 'hero-studio',
    gender: 'male',
    outfitColor: '#10B981',
    bottomColor: '#111827',
    shoeColor: '#F8FAFC',
    glassesStyle: 'aviator',
    glassesColor: '#D4AF37',
    headwear: 'crown',
    showWatch: true,
    showNecklace: true,
    chestSize: 1.2,
    heightScale: 1.06,
  });
  assert.equal(maleCfg.archetype, 'veer');
  const maleRig = buildTalkingCharacter(maleCfg, true);
  assert.ok(maleRig.root.getObjectByName('veer_body_pivot'), 'Male hero custom char must use Veer chassis');
  assert.ok(maleRig.root.getObjectByName('Custom_Glasses_aviator'));
  assert.ok(maleRig.root.getObjectByName('Custom_Headwear_crown'));
  assert.ok(maleRig.root.getObjectByName('Custom_Watch'));
  assert.ok(maleRig.root.getObjectByName('Custom_Necklace'));
  maleRig.dispose();

  // 2. Female Hero custom character -> Meera Indian Female Hero chassis
  const femCfg = generatedSpecToCharacterConfig({
    ...createDefaultCharacterSpec('human'),
    id: 'hero-female-test',
    chassis: 'hero-studio',
    gender: 'female',
    outfitColor: '#EC4899',
    bottomColor: '#4C1D95',
    glassesStyle: 'sunglasses',
    headwear: 'dupatta',
    showEarrings: true,
    showNecklace: true,
    showBindi: true,
    chestSize: 1.28,
    waistSize: 0.88,
    hipSize: 1.15,
  });
  assert.equal(femCfg.archetype, 'meera');
  const femRig = buildTalkingCharacter(femCfg, true);
  assert.ok(femRig.root.name.includes('talk3d_meera_hero'), 'Female hero custom char must use Meera Indian Hero rig');
  assert.ok(femRig.root.getObjectByName('meera_lehenga_skirt'), 'Expected flared lehenga skirt on Meera chassis');
  assert.ok(femRig.root.getObjectByName('meera_dupatta_pallu'), 'Expected diagonal dupatta pallu on Meera chassis');
  assert.ok(femRig.root.getObjectByName('Custom_Glasses_sunglasses'));
  assert.ok(femRig.root.getObjectByName('Custom_Headwear_dupatta'));
  assert.ok(femRig.root.getObjectByName('Custom_Earrings'));
  assert.ok(femRig.root.getObjectByName('Custom_Necklace'));
  assert.ok(femRig.root.getObjectByName('Custom_Bindi'));
  femRig.dispose();

  // 3. Animal Hero custom character -> Bobo Panda chassis
  const animalCfg = generatedSpecToCharacterConfig({
    ...createDefaultCharacterSpec('animal'),
    id: 'hero-animal-test',
    chassis: 'hero-studio',
    species: 'panda',
    furColor: '#FFF7ED',
    furSecondaryColor: '#312E81',
    outfitColor: '#F59E0B',
    glassesStyle: 'round',
    headwear: 'crown',
  });
  assert.equal(animalCfg.archetype, 'panda');
  const animalRig = buildTalkingCharacter(animalCfg, true);
  assert.ok(animalRig.root.getObjectByName('bobo_body_pivot'), 'Animal hero custom char must use Bobo Panda chassis');
  assert.ok(animalRig.root.getObjectByName('bobo_jaw_pivot'), 'Expected hinged talking jaw on hero animal');
  assert.ok(animalRig.root.getObjectByName('Custom_Glasses_round'));
  assert.ok(animalRig.root.getObjectByName('Custom_Headwear_crown'));
  animalRig.dispose();

  // 4. Creator defaults to classic-skinned (so all dress/hair/bottom/shoe/animal controls work live) and still supports hero-studio
  const creatorSrc = fs.readFileSync('src/components/CharacterCreatorView.tsx', 'utf8');
  assert.ok(creatorSrc.includes("chassis: 'classic-skinned'"));
  assert.ok(creatorSrc.includes("id: 'hero-studio'"));
  assert.ok(creatorSrc.includes('buildHeroChassisCharacter'));
});
