import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { CHARACTERS, EMOTION_CATEGORIES } from '../src/config/appConfig.ts';
import { isStudioArchetype, STUDIO_ARCHETYPE_TO_PRESET } from '../src/engine/charStudio/types.ts';

const EXPECTED_STUDIO_ARCHETYPES = [
  'studio-host',
  'studio-indian',
  'studio-mythology',
  'studio-teacher',
  'studio-cop',
  'studio-comedy',
];

function readWorkspaceFile(relPath) {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8');
}

test('6 official TALK3D Style Guide characters are registered and mapped (67 total)', () => {
  assert.equal(CHARACTERS.length, 67, 'Expected 67 total built-in characters (28 Animals + 39 Humans incl. Santa, community cast, 5 funny viral humans & 10 funny viral animals)');

  for (const arch of EXPECTED_STUDIO_ARCHETYPES) {
    assert.equal(isStudioArchetype(arch), true, `Expected ${arch} to pass isStudioArchetype`);
    assert.ok(STUDIO_ARCHETYPE_TO_PRESET[arch], `Expected preset mapping for ${arch}`);
    const found = CHARACTERS.find((c) => c.archetype === arch);
    assert.ok(found, `Expected CHARACTERS entry for archetype ${arch}`);
    assert.equal(found.featured, true, `Expected ${arch} to be featured`);
    assert.equal(found.speciesGroup, 'human', `Expected ${arch} to be in human group`);
  }

  const allTab = EMOTION_CATEGORIES.find((c) => c.id === 'all');
  const favTab = EMOTION_CATEGORIES.find((c) => c.id === 'favorites');
  const styleTab = EMOTION_CATEGORIES.find((c) => c.id === 'style-stars');
  const animalTab = EMOTION_CATEGORIES.find((c) => c.id === 'animal');
  const humanTab = EMOTION_CATEGORIES.find((c) => c.id === 'human');
  assert.ok(allTab?.label.includes('67'), 'All filter label should reflect 67 characters');
  assert.ok(favTab, 'Favorites filter tab should be present');
  assert.ok(styleTab?.label.includes('6'), 'Style Stars filter label should reflect 6 characters');
  assert.ok(animalTab?.label.includes('28'), 'Animals filter label should reflect 28 characters');
  assert.ok(humanTab?.label.includes('39'), 'Humans filter label should reflect 39 characters');
});

test('studioCharacterRig implements full TalkingRigHandle contract and Motion Mimic override', () => {
  const src = readWorkspaceFile('src/engine/charStudio/studioCharacterRig.ts');
  assert.match(src, /mixer,/, 'studioCharacterRig must return mixer');
  assert.match(src, /headMorphMesh:/, 'studioCharacterRig must return headMorphMesh');
  assert.match(src, /customPoseOverride/, 'studioCharacterRig must support Motion Mimic customPoseOverride');
  assert.match(src, /mixer\.stopAllAction\(\)/, 'studioCharacterRig must clean up mixer on dispose');
  assert.match(src, /mixer\.uncacheRoot\(root\)/, 'studioCharacterRig must uncache root on dispose');

  const rigSrc = readWorkspaceFile('src/engine/characterRig.ts');
  assert.match(rigSrc, /if\s*\(isStudioArchetype\(archetype\)\)\s*\{\s*return buildStudioCharacterRig/s,
    'characterRig.ts must route studio-* archetypes to buildStudioCharacterRig');
});

test('shared cached PBR textures are wired across all rigs without tracking for disposal', () => {
  const files = [
    'src/engine/charStudio/characterBuilder.ts',
    'src/engine/characterRig.ts',
    'src/engine/fiveStarsRig.ts',
    'src/engine/ironDoomRig.ts',
    'src/engine/animalRig.ts',
    'src/engine/imageTo3dRig.ts',
  ];

  for (const file of files) {
    const src = readWorkspaceFile(file);
    assert.match(src, /charStudio\/sharedTextures|from '\.\/sharedTextures'/,
      `${file} should import shared PBR texture cache`);
    // Ensure cached getters are never directly passed into track(...)
    assert.doesNotMatch(src, /track\(\s*getShared/,
      `${file} must NEVER pass shared cached textures into track(...)`);
    assert.doesNotMatch(src, /disposables\.push\([^)]*sharedRoundIris|disposables\.push\([^)]*furBumpShared/,
      `${file} must NEVER push shared cached textures into disposables`);
  }
});

test('thumbnailRenderer uses TALK3D dual-glow studio rim lighting and studio-* portrait framing', () => {
  const src = readWorkspaceFile('src/engine/thumbnailRenderer.ts');
  assert.match(src, /rimCyan/, 'thumbnailRenderer should define cyan rim light');
  assert.match(src, /rimViolet/, 'thumbnailRenderer should define violet rim light');
  assert.match(src, /startsWith\('studio-'\)/, 'thumbnailRenderer should frame studio-* avatars');
});
