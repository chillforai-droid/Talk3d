import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ACTION_PRESETS,
  BACKGROUND_PRESETS,
  FURNITURE_SEATING_SCENE_IDS,
  LIGHTING_MOOD_PRESETS,
  SCENIC_ENVIRONMENT_IDS,
  VIRAL_TEMPLATES,
  isSeatedActionType,
  resolveLightingMoodParams,
  resolveSceneCharacterPlacement,
} from '../src/config/appConfig.ts';
import {
  applyAutoCameraMovement,
  applyPodcastAutoCutPose,
  computeCameraShotPose,
  getDuetExtraZ,
  getScenicExtraZ,
} from '../src/engine/actionAnimator.ts';
import { hasSceneAmbience, getSceneAmbienceLabel } from '../src/engine/sceneAmbience.ts';
import { isPunchKeyword } from '../src/engine/viralOverlayRenderer.ts';

const NEW_SCENE_IDS = [
  'coffee-shop',
  'podcast-studio',
  'restaurant-dinner',
  'modern-office',
  'park-bench',
  'living-sofa',
  'train-seat',
  'desi-dhaba',
  'talk-show',
  'rooftop-evening',
];

const FURNITURE_HALF_WIDTHS = {
  'coffee-shop': 0.87,
  'podcast-studio': 0.78,
  'restaurant-dinner': 0.87,
  'modern-office': 0.77,
  'park-bench': 1.19,
  'living-sofa': 0.8,
  'train-seat': 0.88,
  'desi-dhaba': 0.73,
  'talk-show': 0.87,
  'rooftop-evening': 0.87,
};

test('all 10 new scenic environments are registered in presets, scenic set, and furniture seating set', () => {
  const presetIds = new Set(BACKGROUND_PRESETS.map((p) => p.id));
  for (const id of NEW_SCENE_IDS) {
    assert.ok(presetIds.has(id), `Missing BACKGROUND_PRESETS entry for ${id}`);
    assert.ok(SCENIC_ENVIRONMENT_IDS.has(id), `Missing SCENIC_ENVIRONMENT_IDS entry for ${id}`);
    assert.ok(
      FURNITURE_SEATING_SCENE_IDS.has(id),
      `Missing FURNITURE_SEATING_SCENE_IDS entry for ${id} (would spawn duplicate Studio Stool)`
    );
  }
});

test('all 10 new scenes produce finite, non-overlapping poses and clear table edges', () => {
  const combos = [
    ['sit', 'sit'],
    ['stand', 'stand'],
    ['sit', 'stand'],
    ['stand', 'sit'],
  ];
  const tableClearScenes = ['podcast-studio', 'modern-office', 'desi-dhaba'];
  for (const id of NEW_SCENE_IDS) {
    const soloSit = resolveSceneCharacterPlacement(id, false, 'left', 'sit');
    const soloStand = resolveSceneCharacterPlacement(id, false, 'left', 'stand');
    assert.ok(Number.isFinite(soloSit.x) && Number.isFinite(soloStand.x));

    // Confirm standing models sit completely outside desk/table edges (zero leg clipping!)
    if (tableClearScenes.includes(id)) {
      const tableHalfW = FURNITURE_HALF_WIDTHS[id];
      assert.ok(
        Math.abs(soloStand.x) >= tableHalfW + 0.14,
        `${id} soloStand x=${soloStand.x} clips inside desk edge ±${tableHalfW}`
      );
    }

    // Confirm soloSit in 2-chair desk scenes sits directly on the left chair, not floating between chairs
    if (id === 'podcast-studio' || id === 'modern-office') {
      assert.equal(soloSit.x, -0.52, `${id} soloSit must sit on left chair (-0.52)`);
    }

    for (const [leftAct, rightAct] of combos) {
      const left = resolveSceneCharacterPlacement(id, true, 'left', leftAct);
      const right = resolveSceneCharacterPlacement(id, true, 'right', rightAct);
      assert.ok(left.x < right.x, `${id} (${leftAct}/${rightAct}) expected left.x < right.x`);
      const sep = Math.hypot(right.x - left.x, right.z - left.z);
      assert.ok(
        sep >= 0.48,
        `${id} (${leftAct}/${rightAct}) characters too close (${sep.toFixed(2)}m)`
      );
    }
  }
});

test('all 10 scenic environments + arms stay inside 9:16 portrait safe frame for Solo and Duet', () => {
  const halfWAtZ = (z) => Math.tan((34 * Math.PI) / 360) * z * (9 / 16);
  const armReach = 0.28;

  for (const id of NEW_SCENE_IDS) {
    // Solo Stand medium 9:16
    const soloBase = computeCameraShotPose('medium', '9:16', 'stand', 0);
    const soloZ = soloBase.posZ + getScenicExtraZ('9:16', true, false, 'medium');
    const soloHalfW = halfWAtZ(soloZ);
    const soloStand = resolveSceneCharacterPlacement(id, false, 'left', 'stand');
    const requiredSoloW = Math.max(Math.abs(soloStand.x) + armReach, FURNITURE_HALF_WIDTHS[id]);
    assert.ok(
      soloHalfW >= requiredSoloW,
      `${id} Solo 9:16 halfW=${soloHalfW.toFixed(2)}m < required ${requiredSoloW.toFixed(2)}m`
    );

    // Duet Stand medium 9:16 at peak auto-camera speaking pan
    const duetBase = computeCameraShotPose('medium', '9:16', 'stand', 0);
    const duetCam = applyAutoCameraMovement(duetBase, {
      enabled: true,
      shot: 'medium',
      aspectRatio: '9:16',
      timeSec: Math.PI / 0.84,
      isDuet: true,
      activeSpeaker: 'right',
      isSpeaking: true,
      energy: 0.9,
    });
    const duetZ =
      duetCam.posZ + getDuetExtraZ('9:16') + getScenicExtraZ('9:16', true, true, 'medium');
    const duetHalfW = halfWAtZ(duetZ);
    const rightStand = resolveSceneCharacterPlacement(id, true, 'right', 'stand');
    const visibleLeftSpan = duetHalfW - Math.abs(duetCam.posX);
    const requiredDuetW = Math.max(Math.abs(rightStand.x) + armReach, FURNITURE_HALF_WIDTHS[id]);
    assert.ok(
      visibleLeftSpan >= requiredDuetW - 0.04,
      `${id} Duet 9:16 worst-case span=${visibleLeftSpan.toFixed(2)}m < required ${requiredDuetW.toFixed(2)}m`
    );
  }
});

test('applyAutoCameraMovement returns exact basePose when disabled', () => {
  const base = computeCameraShotPose('medium', '9:16', 'stand', 1.2);
  const out = applyAutoCameraMovement(base, {
    enabled: false,
    shot: 'medium',
    aspectRatio: '9:16',
    timeSec: 3.7,
    isDuet: true,
    activeSpeaker: 'right',
    isSpeaking: true,
    energy: 0.9,
  });
  assert.deepEqual(out, base);
});

test('applyAutoCameraMovement produces smooth bounded motion and stays 9:16-safe for Duet', () => {
  const base = computeCameraShotPose('medium', '9:16', 'sit', 0);
  const leftFocus = applyAutoCameraMovement(base, {
    enabled: true,
    shot: 'medium',
    aspectRatio: '9:16',
    timeSec: 0,
    isDuet: true,
    activeSpeaker: 'left',
    isSpeaking: true,
    energy: 0.7,
  });
  const rightFocus = applyAutoCameraMovement(base, {
    enabled: true,
    shot: 'medium',
    aspectRatio: '9:16',
    timeSec: 0,
    isDuet: true,
    activeSpeaker: 'right',
    isSpeaking: true,
    energy: 0.7,
  });
  assert.ok(leftFocus.posX < rightFocus.posX, 'Duet speaker pan should shift left for left speaker and right for right');
  assert.ok(Math.abs(leftFocus.posX) <= 0.26, '9:16 X offset must remain tightly clamped');
  assert.ok(Math.abs(rightFocus.posX) <= 0.26, '9:16 X offset must remain tightly clamped');
  assert.ok(leftFocus.posZ < base.posZ, 'Speaking energy should gently push camera in');

  const extraZ = getDuetExtraZ('9:16') + getScenicExtraZ('9:16', true, true, 'medium');
  const distZ = rightFocus.posZ + extraZ;
  const aspect = 9 / 16;
  const halfH = Math.tan((34 * Math.PI) / 360) * distZ;
  const halfW = halfH * aspect;
  assert.ok(
    halfW >= 1.5,
    `9:16 scenic Duet half-width (${halfW.toFixed(2)}m) too narrow during auto camera push-in`
  );
});

test('applyAutoCameraMovement defaults to enabled when enabled is omitted', () => {
  const base = computeCameraShotPose('medium', '16:9', 'stand', 0);
  const out = applyAutoCameraMovement(base, {
    shot: 'medium',
    aspectRatio: '16:9',
    timeSec: 2.0,
    isSpeaking: true,
    energy: 0.5,
  });
  assert.notDeepEqual(out, base);
});

test('6 new actions and 5 new scene viral templates are registered cleanly', () => {
  const actionIds = new Set(ACTION_PRESETS.map((a) => a.id));
  for (const id of ['sip-drink', 'use-phone', 'type-laptop', 'clap', 'facepalm', 'point-explain']) {
    assert.ok(actionIds.has(id), `Missing ACTION_PRESETS entry for ${id}`);
  }
  assert.equal(isSeatedActionType('type-laptop'), true);
  assert.equal(isSeatedActionType('sit'), true);
  assert.equal(isSeatedActionType('clap'), false);
  assert.equal(
    resolveSceneCharacterPlacement('modern-office', false, 'left', 'type-laptop').x,
    -0.52,
    'type-laptop should seat model on the modern-office left chair'
  );

  const templateIds = new Set(VIRAL_TEMPLATES.map((t) => t.id));
  for (const id of ['coffee-shop-gossip', 'podcast-debate', 'train-comedy', 'dhaba-adda', 'office-meeting']) {
    assert.ok(templateIds.has(id), `Missing VIRAL_TEMPLATES entry for ${id}`);
  }
});

test('lighting mood presets resolve valid lighting parameters for all moods and scenes', () => {
  for (const mood of ['auto', 'day', 'sunset', 'cozy', 'neon', 'studio']) {
    const p = resolveLightingMoodParams('coffee-shop', mood);
    assert.ok(Number.isFinite(p.keyInt) && p.keyInt > 0, `Invalid keyInt for mood ${mood}`);
    assert.ok(Number.isFinite(p.hemiInt) && p.hemiInt > 0, `Invalid hemiInt for mood ${mood}`);
  }
  assert.equal(LIGHTING_MOOD_PRESETS.length, 6);
  assert.equal(resolveLightingMoodParams('coffee-shop', 'auto').id, 'cozy');
  assert.equal(resolveLightingMoodParams('podcast-studio', 'auto').id, 'neon');
  assert.equal(resolveLightingMoodParams('park-bench', 'auto').id, 'day');
});

test('applyPodcastAutoCutPose focuses active speaker and stays wide on both/none', () => {
  const base = computeCameraShotPose('medium', '9:16', 'sit', 0);
  const leftCut = applyPodcastAutoCutPose(base, {
    shot: 'medium',
    aspectRatio: '9:16',
    timeSec: 0,
    isDuet: true,
    activeSpeaker: 'left',
    isSpeaking: true,
  });
  const rightCut = applyPodcastAutoCutPose(base, {
    shot: 'medium',
    aspectRatio: '9:16',
    timeSec: 0,
    isDuet: true,
    activeSpeaker: 'right',
    isSpeaking: true,
  });
  const wideCut = applyPodcastAutoCutPose(base, {
    shot: 'medium',
    aspectRatio: '9:16',
    timeSec: 0,
    isDuet: true,
    activeSpeaker: 'none',
    isSpeaking: false,
  });
  assert.ok(leftCut.posX < wideCut.posX);
  assert.ok(rightCut.posX > wideCut.posX);
  assert.ok(leftCut.posZ < wideCut.posZ);
  assert.ok(Math.abs(leftCut.posX) <= 0.28, 'Podcast cut must remain safe inside 9:16');
});

test('subtitle keyword highlight detects Hindi/Hinglish/English punch words', () => {
  assert.equal(isPunchKeyword('भाई!'), true);
  assert.equal(isPunchKeyword('वाह'), true);
  assert.equal(isPunchKeyword('जबरदस्त'), true);
  assert.equal(isPunchKeyword('WAIT'), true);
  assert.equal(isPunchKeyword('क्या?'), true);
  assert.equal(isPunchKeyword('और'), false);
  assert.equal(isPunchKeyword('table'), false);
});

test('procedural scene ambience engine covers key scenic environments', () => {
  for (const id of ['coffee-shop', 'train-seat', 'park-bench', 'desi-dhaba', 'podcast-studio', 'temple-courtyard']) {
    assert.equal(hasSceneAmbience(id), true, `Missing ambience profile for ${id}`);
    assert.ok(getSceneAmbienceLabel(id).length > 0);
  }
  assert.equal(hasSceneAmbience('non-existent-bg'), false);
});
