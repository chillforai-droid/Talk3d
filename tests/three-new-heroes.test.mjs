import test from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS } from '../src/config/appConfig.ts';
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

const sampleState = {
  timeSec: 1.2,
  isSpeaking: true,
  energy: 0.65,
  onsetStrength: 0.4,
  visemes: { rest: 0, AA: 0.7, EE: 0.2, IH: 0.1, OH: 0.2, OU: 0, FV: 0, MBP: 0 },
  action: 'stand',
  hideStool: true,
};

test('Naagraj (Funny Snake), Bantu (Funny Monkey), and Krishna (Lord Krishna) build, animate, customize & dispose cleanly', () => {
  // 1. Naagraj — Funny Snake Hero
  const snakeChar = CHARACTERS.find((c) => c.id === 'naagraj-hero');
  assert.ok(snakeChar, 'Expected naagraj-hero in CHARACTERS');
  const snakeRig = buildTalkingCharacter(
    {
      ...snakeChar,
      appearanceOverride: { glassesStyle: 'round', headwear: 'crown', outfitColor: '#F59E0B' },
    },
    true
  );
  assert.ok(snakeRig.root.getObjectByName('naagu_cobra_hood'), 'Expected cobra hood on Naagraj');
  assert.ok(snakeRig.root.getObjectByName('naagu_forked_tongue'), 'Expected forked tongue on Naagraj');
  assert.ok(snakeRig.root.getObjectByName('naagu_rattle_tail'), 'Expected rattle tail on Naagraj');
  assert.ok(snakeRig.root.getObjectByName('Custom_Glasses_round'));
  snakeRig.update({ ...sampleState, reaction: 'funny' }, 0.016);
  snakeRig.dispose();

  // 2. Bantu — Funny Monkey Hero
  const monkeyChar = CHARACTERS.find((c) => c.id === 'bantu-hero');
  assert.ok(monkeyChar, 'Expected bantu-hero in CHARACTERS');
  const monkeyRig = buildTalkingCharacter(
    {
      ...monkeyChar,
      appearanceOverride: { glassesStyle: 'aviator', headwear: 'cap', bottomColor: '#0F172A' },
    },
    true
  );
  assert.ok(monkeyRig.root.getObjectByName('bantu_tail'), 'Expected curled tail on Bantu');
  assert.ok(monkeyRig.root.getObjectByName('bantu_jaw_pivot'), 'Expected hinged jaw on Bantu');
  assert.ok(monkeyRig.root.getObjectByName('Custom_Glasses_aviator'));
  monkeyRig.update({ ...sampleState, reaction: 'laughing' }, 0.016);
  monkeyRig.dispose();

  // 3. Krishna — Lord Krishna Hero
  const krishnaChar = CHARACTERS.find((c) => c.id === 'krishna-hero');
  assert.ok(krishnaChar, 'Expected krishna-hero in CHARACTERS');
  const krishnaRig = buildTalkingCharacter(
    {
      ...krishnaChar,
      appearanceOverride: { outfitColor: '#EAB308', glassesStyle: 'none' },
    },
    true
  );
  assert.ok(krishnaRig.root.getObjectByName('krishna_divine_halo'), 'Expected Prabhamandal halo on Krishna');
  assert.ok(krishnaRig.root.getObjectByName('krishna_mukut'), 'Expected Mukut crown on Krishna');
  assert.ok(krishnaRig.root.getObjectByName('krishna_mor_pankh'), 'Expected Mor Pankh feather on Krishna');
  assert.ok(krishnaRig.root.getObjectByName('krishna_bansuri'), 'Expected golden Bansuri flute on Krishna');
  krishnaRig.update({ ...sampleState, reaction: 'love' }, 0.016);
  krishnaRig.dispose();

  // 4. Shiva — Lord Shiva Hero
  const shivaChar = CHARACTERS.find((c) => c.id === 'shiva-hero');
  assert.ok(shivaChar, 'Expected shiva-hero in CHARACTERS');
  const shivaRig = buildTalkingCharacter(
    {
      ...shivaChar,
      appearanceOverride: { glassesStyle: 'none' },
    },
    true
  );
  assert.ok(shivaRig.root.getObjectByName('shiva_divine_halo'), 'Expected halo aura on Shiva');
  assert.ok(shivaRig.root.getObjectByName('shiva_trishul'), 'Expected Trishul on Shiva');
  assert.ok(shivaRig.root.getObjectByName('shiva_vasuki_nag'), 'Expected Vasuki cobra on Shiva');
  assert.ok(shivaRig.root.getObjectByName('shiva_chandra'), 'Expected Chandra moon on Shiva');
  shivaRig.update({ ...sampleState, reaction: 'love' }, 0.016);
  shivaRig.dispose();

  // 5. Hanuman — Lord Hanuman Hero
  const hanumanChar = CHARACTERS.find((c) => c.id === 'hanuman-hero');
  assert.ok(hanumanChar, 'Expected hanuman-hero in CHARACTERS');
  const hanumanRig = buildTalkingCharacter(
    {
      ...hanumanChar,
      appearanceOverride: { outfitColor: '#F59E0B', glassesStyle: 'none' },
    },
    true
  );
  assert.ok(hanumanRig.root.getObjectByName('hanuman_divine_halo'), 'Expected golden halo on Hanuman');
  assert.ok(hanumanRig.root.getObjectByName('hanuman_golden_gada'), 'Expected golden Gada mace on Hanuman');
  assert.ok(hanumanRig.root.getObjectByName('hanuman_mukut'), 'Expected Mukut crown on Hanuman');
  assert.ok(hanumanRig.root.getObjectByName('hanuman_tail'), 'Expected sacred curved tail on Hanuman');
  hanumanRig.update({ ...sampleState, reaction: 'love' }, 0.016);
  hanumanRig.dispose();
});
