import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ACTION_PRESETS,
  BACKGROUND_PRESETS,
  CHARACTERS,
  EMOTION_CATEGORIES,
  FURNITURE_SEATING_SCENE_IDS,
  LIGHTING_MOOD_PRESETS,
  PROP_PRESETS,
  REACTION_PRESETS,
  SCENIC_ENVIRONMENT_IDS,
  SCRIPT_IDEA_PRESETS,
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
import { buildCommunityCastCharacter, isCommunityArchetype } from '../src/engine/communityCastRig.ts';
import { buildFunnyViralPackCharacter, isFunnyViralPackArchetype } from '../src/engine/funnyViralPackRig.ts';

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

    // Confirm soloSit & soloStand in dual-chair scenes center at x=0 and soloStand clears desks on Z!
    if (tableClearScenes.includes(id)) {
      assert.equal(soloSit.x, 0, `${id} soloSit must center at x=0`);
      assert.equal(soloStand.x, 0, `${id} soloStand must center at x=0`);
      assert.ok(soloStand.z >= 0.62, `${id} soloStand z=${soloStand.z} must clear front desk (z<=0.50)`);
    }

    if (id === 'podcast-studio' || id === 'modern-office') {
      assert.equal(soloSit.x, 0, `${id} soloSit must sit on centered Solo chair (x=0)`);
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

test('all 10 older classic scenes are grounded in SCENE_SEATING_LAYOUTS (no leg clipping into chabutra/temple)', () => {
  const OLD_SCENE_IDS = [
    'village-chabutra',
    'village-charpai',
    'bedroom-palang',
    'tea-stall',
    'temple-courtyard',
    'village-farm',
    'home-interior',
    'school-classroom',
    'jungle-river',
    'market-street',
  ];
  for (const id of OLD_SCENE_IDS) {
    const soloStand = resolveSceneCharacterPlacement(id, false, 'left', 'stand');
    const soloSit = resolveSceneCharacterPlacement(id, false, 'left', 'sit');
    const left = resolveSceneCharacterPlacement(id, true, 'left', 'stand');
    const right = resolveSceneCharacterPlacement(id, true, 'right', 'stand');
    assert.ok(Number.isFinite(soloStand.y) && Number.isFinite(soloSit.y));
    assert.ok(left.x < right.x, `${id} expected left.x < right.x`);
    assert.ok(right.x - left.x >= 0.7, `${id} duet separation too narrow`);
  }
  assert.ok(resolveSceneCharacterPlacement('village-chabutra', false, 'left', 'stand').y >= 0.38, 'chabutra stand must rest on stone slab top (0.39)');
  assert.ok(resolveSceneCharacterPlacement('village-chabutra', true, 'left', 'stand').y >= 0.38);
  assert.ok(resolveSceneCharacterPlacement('temple-courtyard', false, 'left', 'stand').y >= 0.13, 'temple stand must rest on stone platform (0.14)');
  assert.ok(resolveSceneCharacterPlacement('bedroom-palang', false, 'left', 'sit').y >= 0.07, 'palang sit must rest on mattress');
});

test('all 10 scenic environments + arms stay inside 9:16 portrait safe frame for Solo and Duet', async () => {
  const fs = await import('node:fs');
  const halfWAtZ = (z) => Math.tan((34 * Math.PI) / 360) * z * (9 / 16);
  const armReach = 0.36;

  // Guard against OrbitControls.maxDistance silently clamping 9:16 Duet scenic shots
  const stageSrc = fs.readFileSync('src/components/TalkingStage3D.tsx', 'utf8');
  const maxDistMatch = stageSrc.match(/controls\.maxDistance\s*=\s*([0-9.]+)/);
  assert.ok(maxDistMatch, 'Expected controls.maxDistance declaration in TalkingStage3D.tsx');
  const maxDistance = Number(maxDistMatch[1]);

  let worstCaseZ = 0;
  for (const id of NEW_SCENE_IDS) {
    // Solo Stand medium 9:16
    const soloBase = computeCameraShotPose('medium', '9:16', 'stand', 0);
    const soloZ = soloBase.posZ + getScenicExtraZ('9:16', true, false, 'medium');
    worstCaseZ = Math.max(worstCaseZ, soloZ);
    const soloHalfW = halfWAtZ(soloZ);
    const soloStand = resolveSceneCharacterPlacement(id, false, 'left', 'stand');
    const requiredSoloW = Math.max(Math.abs(soloStand.x) + armReach, FURNITURE_HALF_WIDTHS[id]);
    assert.ok(
      soloHalfW >= requiredSoloW,
      `${id} Solo 9:16 halfW=${soloHalfW.toFixed(2)}m < required ${requiredSoloW.toFixed(2)}m`
    );

    // Duet across all 4 seating combinations (sit/sit, stand/stand, sit/stand, stand/sit)
    for (const [leftAct, rightAct] of [
      ['sit', 'sit'],
      ['stand', 'stand'],
      ['sit', 'stand'],
      ['stand', 'sit'],
    ]) {
      const leadPose = resolveSceneCharacterPlacement(id, true, 'left', leftAct);
      const partnerPose = resolveSceneCharacterPlacement(id, true, 'right', rightAct);
      const outerX = Math.max(Math.abs(leadPose.x), Math.abs(partnerPose.x));
      const requiredDuetW = Math.max(outerX + armReach, FURNITURE_HALF_WIDTHS[id]);

      const duetBase = computeCameraShotPose('medium', '9:16', leftAct, 0);
      const extraZ = getDuetExtraZ('9:16') + getScenicExtraZ('9:16', true, true, 'medium');
      worstCaseZ = Math.max(worstCaseZ, duetBase.posZ + extraZ);

      const smoothCam = applyAutoCameraMovement(duetBase, {
        enabled: true,
        shot: 'medium',
        aspectRatio: '9:16',
        timeSec: Math.PI / 0.84,
        isDuet: true,
        activeSpeaker: 'right',
        isSpeaking: true,
        energy: 0.9,
      });
      const smoothSpan = halfWAtZ(smoothCam.posZ + extraZ) - Math.abs(smoothCam.posX);
      assert.ok(
        smoothSpan >= requiredDuetW,
        `${id} Duet (${leftAct}/${rightAct}) smooth-auto 9:16 span=${smoothSpan.toFixed(2)}m < required ${requiredDuetW.toFixed(2)}m`
      );

      const podcastCam = applyPodcastAutoCutPose(duetBase, {
        enabled: true,
        shot: 'medium',
        aspectRatio: '9:16',
        timeSec: 0,
        isDuet: true,
        activeSpeaker: 'right',
        isSpeaking: true,
        energy: 0.9,
      });
      const podcastSpan = halfWAtZ(podcastCam.posZ + extraZ) - Math.abs(podcastCam.posX);
      assert.ok(
        podcastSpan >= requiredDuetW,
        `${id} Duet (${leftAct}/${rightAct}) podcast-cut 9:16 span=${podcastSpan.toFixed(2)}m < required ${requiredDuetW.toFixed(2)}m`
      );
    }
  }

  assert.ok(
    maxDistance >= worstCaseZ + 1.5,
    `TalkingStage3D controls.maxDistance=${maxDistance} would clamp worst-case 9:16 Duet scenic camera Z=${worstCaseZ.toFixed(2)}`
  );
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
    0,
    'type-laptop in Solo mode should seat model on the centered modern-office chair (x=0)'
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

test('14 community cast characters (incl. Santa + 5 funny viral models), 5 new props, favorites tab, and 8 script ideas are wired cleanly', () => {
  assert.equal(CHARACTERS.length, 67, 'Expected 67 total characters');
  const newIds = [
    'ganesha-hero',
    'ram-hero',
    'chintu-kid',
    'doctor-hero',
    'sethji-boss',
    'aunty-padosi',
    'robo-hero',
    'santa-hero',
    'pappu-chaiwala',
    'bholu-bodybuilder',
    'raju-rickshaw',
    'inspector-golmaal',
    'munna-bhaiya',
    'lomdi-fox',
  ];
  for (const id of newIds) {
    const ch = CHARACTERS.find((c) => c.id === id);
    assert.ok(ch, `Missing CHARACTERS entry for ${id}`);
    assert.equal(isCommunityArchetype(ch.archetype), true, `Expected ${ch.archetype} to match isCommunityArchetype`);
    assert.equal(ch.planTier, 'free', `Expected ${id} to be free`);
    const rig = buildCommunityCastCharacter(ch, false);
    assert.ok(rig.root && rig.mixer && rig.headMorphMesh, `Incomplete rig for ${id}`);
    rig.update(
      {
        timeSec: 1.2,
        isSpeaking: true,
        energy: 0.72,
        visemes: { rest: 0, AA: 0.65, EE: 0.1, IH: 0, OH: 0.15, OU: 0, FV: 0, MBP: 0 },
        reaction: ch.defaultReaction ?? 'funny',
        action: 'sip-drink',
        prop: 'coffee-mug',
      },
      0.016
    );
    rig.dispose();
  }

  const propIds = new Set(PROP_PRESETS.map((p) => p.id));
  for (const p of ['smartphone', 'coffee-mug', 'mini-laptop', 'bouquet', 'mic-stand']) {
    assert.ok(propIds.has(p), `Missing PROP_PRESETS entry for ${p}`);
  }

  assert.ok(
    EMOTION_CATEGORIES.some((c) => c.id === 'favorites'),
    'Expected favorites tab in EMOTION_CATEGORIES'
  );

  const actionIds = new Set(ACTION_PRESETS.map((a) => a.id));
  const reactionIds = new Set(REACTION_PRESETS.map((r) => r.id));
  assert.equal(SCRIPT_IDEA_PRESETS.length, 8, 'Expected 8 Hindi/Hinglish script ideas');
  for (const idea of SCRIPT_IDEA_PRESETS) {
    assert.ok(idea.title.length > 0 && idea.text.length > 10, `Invalid script idea ${idea.id}`);
    assert.ok(actionIds.has(idea.suggestedAction), `Invalid action ${idea.suggestedAction} in ${idea.id}`);
    assert.ok(propIds.has(idea.suggestedProp), `Invalid prop ${idea.suggestedProp} in ${idea.id}`);
    assert.ok(reactionIds.has(idea.suggestedReaction), `Invalid reaction ${idea.suggestedReaction} in ${idea.id}`);
  }
});

test('10 funny viral animal 3D characters build, animate, and dispose cleanly', () => {
  const funnyIds = [
    'motu-mendhak',
    'bakra-bhai',
    'patla-murga',
    'chashmewala-suar',
    'gadha-guru',
    'batakh-babu',
    'oont-pahalwan',
    'gilhari-rani',
    'pahalwan-gorilla',
    'aalsi-billi',
  ];
  for (const id of funnyIds) {
    const ch = CHARACTERS.find((c) => c.id === id);
    assert.ok(ch, `Missing CHARACTERS entry for ${id}`);
    assert.equal(ch.speciesGroup, 'animal', `Expected ${id} to be animal`);
    assert.equal(ch.planTier, 'free', `Expected ${id} to be free`);
    assert.equal(isFunnyViralPackArchetype(ch.archetype), true, `Expected ${ch.archetype} to pass isFunnyViralPackArchetype`);
    const rig = buildFunnyViralPackCharacter(ch, false);
    assert.ok(rig.root && rig.mixer && rig.headMorphMesh, `Incomplete rig for ${id}`);
    rig.update(
      {
        timeSec: 1.0,
        isSpeaking: true,
        energy: 0.78,
        visemes: { rest: 0, AA: 0.65, EE: 0.1, IH: 0, OH: 0.15, OU: 0, FV: 0, MBP: 0 },
        reaction: ch.defaultReaction ?? 'funny',
        action: 'dance',
        prop: 'none',
      },
      0.016
    );
    rig.dispose();
  }
});
