import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('StudioAccordion exposes accessible aria-expanded toggle with rotating arrow', () => {
  const src = read('src/components/StudioAccordion.tsx');
  assert.match(src, /aria-expanded=\{open\}/);
  assert.match(src, /ChevronDown/);
  assert.match(src, /rotate-180/);
});

test('StudioView keeps 3D preview sticky on mobile with Mini/Full and Pin controls', () => {
  const studio = read('src/components/StudioView.tsx');
  assert.match(studio, /sticky top-14 z-20 lg:static/);
  assert.match(studio, /mobileStagePinned/);
  assert.match(studio, /mobileStageExpanded/);
  assert.match(studio, /revealMobilePreviewIfNeeded/);
  assert.match(studio, /stageClassName=/);

  const stage = read('src/components/TalkingStage3D.tsx');
  assert.match(stage, /stageClassName\?: string;/);
  assert.match(stage, /stageClassName \|\|/);
});

test('StudioView collapses every major feature section behind arrow accordions on mobile by default', () => {
  const studio = read('src/components/StudioView.tsx');
  assert.match(studio, /const isDesktop = typeof window !== 'undefined' \? window\.innerWidth >= 1024 : true;/);
  for (const key of ['models', 'templates', 'action', 'props', 'reaction', 'voice', 'tts', 'tools']) {
    assert.match(studio, new RegExp(`${key}: isDesktop`));
  }
  const accordionMatches = studio.match(/<StudioAccordion\b/g) || [];
  assert.ok(accordionMatches.length >= 6, `expected >=6 StudioAccordion sections, got ${accordionMatches.length}`);
  assert.match(studio, /Export, Outfit, Scene &amp; Audio Tools/);
});
