import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { ANIMAL_ARCHETYPES, isAnimalArchetype, customRigToCharacterConfig } from '../src/config/appConfig.ts';

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('snake is registered as a real 3D AnimalArchetype and routed properly', () => {
  assert.ok(ANIMAL_ARCHETYPES.has('snake'));
  assert.equal(isAnimalArchetype('snake'), true);

  const snakeCustomRig = {
    id: 'img3d-snake-test',
    name: 'Cute Snake',
    createdAtMs: Date.now(),
    mode: 'stylized-3d',
    species: 'animal',
    cutoutImageDataUrl: 'data:image/png;base64,AAAA',
    originalImageDataUrl: 'data:image/png;base64,AAAA',
    bgRemovalEnabled: true,
    bgTolerance: 30,
    subjectBox: { x: 0.1, y: 0.05, w: 0.8, h: 0.9 },
    headBox: { x: 0.28, y: 0.08, w: 0.44, h: 0.36 },
    mouthSplitY: 0.72,
    eyeY: 0.36,
    proportions: { headScale: 1.0, torsoWidth: 1.0, torsoHeight: 1.0, limbThickness: 1.0 },
    palette: {
      skinColor: '#8DB642',
      hairColor: '#5B7A29',
      browColor: '#5B7A29',
      outfitColor: '#F3BA63',
      outfitAccent: '#F3BA63',
      pantsColor: '#8DB642',
      eyeColor: '#7C4D1E',
      cheekColor: '#F59E0B',
      shoeColor: '#8DB642',
    },
    traits: {
      subjectKind: 'animal',
      animalArchetype: 'snake',
      useOriginalCutout: false,
      hairStyle: 'bald',
      hasGlasses: false,
      hasMoustache: false,
      hasBeard: false,
      defaultReaction: 'funny',
    },
    analysisSource: 'local-canvas',
    analysisSummary: 'Cute coiled 3D talking snake',
  };

  const charConfig = customRigToCharacterConfig(snakeCustomRig);
  assert.equal(charConfig.speciesGroup, 'animal');
  assert.equal(charConfig.archetype, 'snake');
  assert.equal(charConfig.skinColor, '#8DB642');
  assert.equal(charConfig.outfitColor, '#F3BA63');
});

test('imageTo3dAnalyzer preserves transparent PNG alpha via white backdrop & detects snake keywords', () => {
  const analyzerSrc = read('src/engine/imageTo3dAnalyzer.ts');
  assert.match(analyzerSrc, /hiCtx\.fillStyle = '#FFFFFF'/);
  assert.match(analyzerSrc, /aiCtx\.fillStyle = '#FFFFFF'/);
  assert.match(analyzerSrc, /snake\|serpent\|cobra\|python\|viper\|anaconda\|naag\|nag\|saamp/);
  assert.match(analyzerSrc, /sampleDominantCreatureColors/);
  assert.match(analyzerSrc, /edgeSamples/);
});

test('server.ts maps snake images to animalArchetype snake with useOriginalCutout=false', () => {
  const serverSrc = read('server.ts');
  assert.match(serverSrc, /animalArchetype="snake" and set useOriginalCutout=false/);
  assert.match(serverSrc, /'snake',/);
});

test('animalRig delegates snake to buildSnakeCharacter and cutout rig uses dynamic aspect ratio', () => {
  const animalSrc = read('src/engine/animalRig.ts');
  assert.match(animalSrc, /if \(archetype === 'snake'\)/);
  assert.match(animalSrc, /buildSnakeCharacter/);

  const snakeSrc = read('src/engine/snakeRig.ts');
  assert.match(snakeSrc, /TubeGeometry/);
  assert.match(snakeSrc, /jawPivot/);
  assert.match(snakeSrc, /tongueMesh/);
  assert.match(snakeSrc, /tailPivot/);
  assert.match(snakeSrc, /headMorphMesh: headMesh/);

  const rigSrc = read('src/engine/imageTo3dRig.ts');
  assert.match(rigSrc, /new THREE\.PlaneGeometry\(cutoutSize\.w, cutoutSize\.h\)/);
});
