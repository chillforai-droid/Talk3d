import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  AUTO_TALKING_SEQUENCE,
  DEMO_EMOTIONS,
  DEMO_MOUTH_SHAPES,
  LIP_SYNC_PIPELINE_STEPS,
  LIP_SYNC_PRODUCTION_VISEMES,
  AI_LIP_SYNC_FAQS,
} from '../src/config/lipSyncDemoConfig.ts';
import { buildClientJsonLdGraph } from '../src/config/seoConfig.ts';
import { buildJsonLdGraph, renderRouteHtml } from '../seo-prerender.mjs';

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const manifest = JSON.parse(read('seo-routes.json'));

test('ai-lip-sync route preserves URL and exact SEO title', () => {
  const route = manifest.routes.find((r) => r.page === 'ai-lip-sync');
  assert.ok(route, 'ai-lip-sync route must exist in seo-routes.json');
  assert.equal(route.path, '/ai-lip-sync');
  assert.equal(
    route.title,
    'Real-Time 3D Lip Sync Online — Audio-to-Mouth Animation | TALK3D'
  );
  assert.equal(route.h1, 'Real-Time 3D Lip Sync Online – Make Your Avatar Talk');
  assert.equal(route.includeInSitemap, true);
});

test('demo config exposes all 8 mouth shapes, 6 emotions, 5 pipeline steps, and 8 production visemes', () => {
  assert.equal(DEMO_MOUTH_SHAPES.length, 8);
  const mouthIds = DEMO_MOUTH_SHAPES.map((m) => m.id);
  for (const id of [
    'neutral',
    'slightly_open',
    'wide_open',
    'smile',
    'rounded_o',
    'closed_lips',
    'wide_vowel',
    'narrow_vowel',
  ]) {
    assert.ok(mouthIds.includes(id), `missing mouth shape: ${id}`);
  }

  assert.equal(DEMO_EMOTIONS.length, 6);
  const emotionIds = DEMO_EMOTIONS.map((e) => e.id);
  for (const id of ['happy', 'sad', 'angry', 'surprised', 'thinking', 'laughing']) {
    assert.ok(emotionIds.includes(id), `missing emotion: ${id}`);
  }

  assert.equal(LIP_SYNC_PIPELINE_STEPS.length, 5);
  assert.ok(AUTO_TALKING_SEQUENCE.length >= 10);

  assert.equal(LIP_SYNC_PRODUCTION_VISEMES.length, 8);
  const visemeCodes = LIP_SYNC_PRODUCTION_VISEMES.map((v) => v.code);
  for (const code of ['rest', 'AA', 'EE', 'IH', 'OH', 'OU', 'FV', 'MBP']) {
    assert.ok(visemeCodes.includes(code), `missing production viseme: ${code}`);
  }
});

test('8 visible FAQs stay strictly synced with seo-routes.json and emit FAQPage JSON-LD', () => {
  assert.equal(AI_LIP_SYNC_FAQS.length, 8);
  assert.ok(Array.isArray(manifest.aiLipSyncFaqItems));
  assert.equal(manifest.aiLipSyncFaqItems.length, 8);
  assert.deepEqual(manifest.aiLipSyncFaqItems, AI_LIP_SYNC_FAQS);

  const clientLd = buildClientJsonLdGraph('ai-lip-sync');
  assert.ok(clientLd);
  const clientFaq = clientLd['@graph'].find((n) => n['@type'] === 'FAQPage');
  assert.ok(clientFaq, 'client JSON-LD on /ai-lip-sync must include FAQPage');
  assert.equal(clientFaq.mainEntity.length, 8);

  const route = manifest.routes.find((r) => r.page === 'ai-lip-sync');
  const ssrLd = buildJsonLdGraph(route, manifest);
  const ssrFaq = ssrLd['@graph'].find((n) => n['@type'] === 'FAQPage');
  assert.ok(ssrFaq, 'prerender JSON-LD on /ai-lip-sync must include FAQPage');
  assert.equal(ssrFaq.mainEntity.length, 8);

  const template = '<!doctype html><html><head></head><body><div id="root"></div></body></html>';
  const rendered = renderRouteHtml(template, '/ai-lip-sync', manifest);
  assert.equal(rendered.status, 200);
  assert.match(rendered.html, /Real-Time 3D Lip Sync Online – Make Your Avatar Talk/);
  assert.match(rendered.html, /Frequently Asked Questions/);
  for (const item of manifest.aiLipSyncFaqItems) {
    assert.ok(rendered.html.includes(item.q.replace(/&/g, '&amp;')), `missing FAQ in HTML: ${item.q}`);
  }
});

test('AiLipSyncSeoView preserves required headings and connects to real routes', () => {
  const src = read('src/components/SeoLandingPagesView.tsx');
  const start = src.indexOf('export const AiLipSyncSeoView');
  const end = src.indexOf('export const TextToTalkingAvatarView');
  assert.ok(start > -1 && end > start);
  const view = src.slice(start, end);

  for (const heading of [
    'Real-Time 3D Lip Sync Online – Make Your Avatar Talk',
    'Try Our Interactive 3D Lip Sync Demo',
    'How Audio-to-3D Lip Sync Works',
    'Explore Different 3D Mouth Shapes',
    'Create Talking 3D Avatar Videos with TALK3D',
    'Supported Audio Formats',
    'Frequently Asked Questions',
  ]) {
    assert.ok(view.includes(heading), `missing required heading: ${heading}`);
  }

  for (const page of ['page="studio"', 'page="home"', 'page="plans"']) {
    assert.ok(view.includes(page), `missing CTA link for ${page}`);
  }
  assert.ok(view.includes('AiLipSyncDemoSection'));
  assert.ok(view.includes('LipSyncPipelineTimeline'));
});

test('3D demo canvas handles reduced motion, WebGL fallback, and clean resource disposal', () => {
  const canvasSrc = read('src/components/LipSyncDemoCanvas.tsx');
  assert.match(canvasSrc, /buildCharacterRig/);
  assert.match(canvasSrc, /webglcontextlost/);
  assert.match(canvasSrc, /StaticAvatarFallback/);
  assert.match(canvasSrc, /reducedMotion/);
  assert.match(canvasSrc, /rig\?\.dispose\(\)/);
  assert.match(canvasSrc, /renderer\.forceContextLoss\(\)/);
  assert.match(canvasSrc, /envTex\?\.dispose\(\)/);
});

test('demo section separates preview from production and cleans up local audio/mic resources', () => {
  const sectionSrc = read('src/components/AiLipSyncDemoSection.tsx');
  assert.match(sectionSrc, /lazy\(\(\) => import\('\.\/LipSyncDemoCanvas'\)\)/);
  assert.match(sectionSrc, /not phoneme-accurate Studio sync/i);
  assert.match(sectionSrc, /never uploaded/i);
  assert.match(sectionSrc, /getTracks\(\)\.forEach/);
  assert.match(sectionSrc, /audioCtxRef\.current\.close/);
  assert.match(sectionSrc, /URL\.revokeObjectURL/);
  assert.doesNotMatch(sectionSrc, /activePipelineStep/, 'unused activePipelineStep should stay removed');
  assert.match(sectionSrc, /prefers-reduced-motion: reduce/);
});
