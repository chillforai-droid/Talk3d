import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAppearanceOverride, CHARACTERS, getCharacterAppearanceKey } from '../src/config/appConfig.ts';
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

test('Universal customizer works on Veer, Bobo Panda, Studio Stars, Classic Humans, Animals, and Snake', () => {
  const sampleIds = [
    'veer-hero',
    'bobo-panda',
    'studio-indian-female',
    'siya-girl',
    'simba-lion',
    'nagu-snake',
  ];

  for (const id of sampleIds) {
    const base = CHARACTERS.find((c) => c.id === id);
    assert.ok(base, `Expected catalog model ${id}`);

    const customized = applyAppearanceOverride(base, {
      outfitColor: '#E11D48',
      outfitAccent: '#FBBF24',
      bottomColor: '#1E293B',
      shoeColor: '#F8FAFC',
      skinColor: id === 'bobo-panda' ? '#FFF7ED' : '#E8B89A',
      hairColor: '#111827',
      glassesStyle: 'aviator',
      glassesColor: '#D4AF37',
      headwear: 'crown',
      showEarrings: true,
      showNecklace: true,
      showBindi: true,
      showWatch: base.speciesGroup !== 'animal',
      chestSize: 1.25,
      waistSize: 0.9,
      hipSize: 1.15,
      shoulderSize: 1.1,
      heightScale: 1.08,
      headScale: 1.05,
    });

    assert.notEqual(
      getCharacterAppearanceKey(base),
      getCharacterAppearanceKey(customized),
      `Expected appearance cache key to change for ${id}`
    );

    const rig = buildTalkingCharacter(customized, true);
    assert.ok(rig.root.getObjectByName('Custom_Glasses_aviator'), `Expected glasses on ${id}`);
    assert.ok(rig.root.getObjectByName('Custom_Headwear_crown'), `Expected crown on ${id}`);
    assert.ok(rig.root.getObjectByName('Custom_Earrings'), `Expected earrings on ${id}`);
    assert.ok(rig.root.getObjectByName('Custom_Necklace'), `Expected necklace on ${id}`);
    assert.ok(rig.root.getObjectByName('Custom_Bindi'), `Expected bindi on ${id}`);
    if (id === 'veer-hero' || id === 'studio-indian-female' || id === 'siya-girl') {
      assert.ok(rig.root.getObjectByName('Custom_Watch'), `Expected watch on ${id}`);
    }
    assert.ok(Math.abs(rig.root.scale.y - 1.08) < 0.02, `Expected heightScale applied on ${id}`);
    rig.dispose();
  }
});
