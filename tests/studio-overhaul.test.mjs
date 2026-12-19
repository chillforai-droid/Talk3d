import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ACTION_PRESETS,
  BACKGROUND_PRESETS,
  CHARACTERS,
  FURNITURE_SEATING_SCENE_IDS,
  PROP_PRESETS,
  REAL_OUTFIT_PRESETS,
  SCENIC_ENVIRONMENT_IDS,
  applyAppearanceOverride,
  customRigToCharacterConfig,
  getCharacterAppearanceKey,
  getCustomRigSubjectKind,
  hasCustomSeatFurniture,
  isScenicEnvironmentBackground,
  isSubscriptionActive,
} from '../src/config/appConfig.ts';
import {
  computeCameraShotPose,
  createActionSmoother,
  updateActionPose,
} from '../src/engine/actionAnimator.ts';
import {
  STAGE_OBJECT_PRESETS,
  STORY_TEMPLATES,
} from '../src/config/storyPresets.ts';
import { computeMountedSeatTransform } from '../src/engine/stageObjects3D.ts';

test('REAL_OUTFIT_PRESETS includes default plus 10 subscription-gated real 3D outfits', () => {
  assert.equal(REAL_OUTFIT_PRESETS.length, 11);
  assert.equal(REAL_OUTFIT_PRESETS[0].id, 'default');
  assert.equal(REAL_OUTFIT_PRESETS[0].requiresSubscription, false);

  const expectedOutfits = [
    'kurta-pajama',
    'saree-drape',
    'lehenga-choli',
    'sherwani',
    'denim-hoodie',
    'business-suit',
    'police-uniform',
    'doctor-coat',
    'sports-jersey',
    'farmer-dhoti',
  ];

  const outfitIds = new Set(REAL_OUTFIT_PRESETS.map((o) => o.id));
  for (const id of expectedOutfits) {
    assert.ok(outfitIds.has(id), `Missing real outfit preset: ${id}`);
    const preset = REAL_OUTFIT_PRESETS.find((o) => o.id === id);
    assert.equal(preset?.requiresSubscription, true, `Outfit ${id} must require subscription`);
  }
});

test('Option A Image-to-3D routing supports human, real 3D animal, and object cutout rigs', () => {
  const baseRig = {
    id: 'rig_opt_a',
    name: 'Test Subject',
    createdAt: Date.now(),
    species: 'human',
    mode: 'photo-3d',
    originalImageDataUrl: 'data:image/png;base64,AA==',
    faceCropDataUrl: 'data:image/png;base64,AA==',
    cutoutImageDataUrl: 'data:image/png;base64,AA==',
    subjectBox: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 },
    headBox: { x: 0.3, y: 0.15, w: 0.4, h: 0.3 },
    mouthSplitY: 0.72,
    eyeY: 0.38,
    proportions: {
      headScale: 1,
      torsoHeight: 1,
      torsoWidth: 1,
      limbThickness: 1,
      heightScale: 1,
    },
    palette: {
      skinColor: '#E0AE8E',
      hairColor: '#1E293B',
      outfitColor: '#2563EB',
      outfitAccent: '#F8FAFC',
      eyeColor: '#1E293B',
      lipColor: '#B95E60',
      cheekColor: '#F472B6',
    },
    traits: {
      gender: 'female',
      ageGroup: 'young-adult',
      hairStyle: 'long-straight',
      facialHair: 'none',
      outfitType: 'dress',
      outfitPattern: 'solid',
      sleeveStyle: 'short',
      glasses: 'none',
      headwear: 'none',
      bodyBuild: 'average',
      defaultReaction: 'funny',
      subjectKind: 'human',
      detectedRealOutfitId: 'saree-drape',
    },
  };

  // Human preserves photo-3d + detectedRealOutfitId
  assert.equal(getCustomRigSubjectKind(baseRig), 'human');
  const humanChar = customRigToCharacterConfig(baseRig);
  assert.equal(humanChar.speciesGroup, 'human');
  assert.equal(humanChar.realOutfitId, 'saree-drape');

  // Animal routes to real 3D animal rig archetype
  const animalRig = {
    ...baseRig,
    species: 'animal',
    mode: 'stylized-3d',
    traits: {
      ...baseRig.traits,
      subjectKind: 'animal',
      animalArchetype: 'dog',
      useOriginalCutout: false,
    },
  };
  assert.equal(getCustomRigSubjectKind(animalRig), 'animal');
  const animalChar = customRigToCharacterConfig(animalRig);
  assert.equal(animalChar.speciesGroup, 'animal');
  assert.equal(animalChar.archetype, 'dog');
  assert.notEqual(getCharacterAppearanceKey(humanChar), getCharacterAppearanceKey(animalChar));

  // Object routes to cutout mode (never turned into human)
  const objectRig = {
    ...baseRig,
    species: 'animal',
    traits: {
      ...baseRig.traits,
      subjectKind: 'object',
      objectLabel: 'Red Car',
      useOriginalCutout: true,
    },
  };
  assert.equal(getCustomRigSubjectKind(objectRig), 'object');
  const objectChar = customRigToCharacterConfig(objectRig);
  assert.notEqual(getCharacterAppearanceKey(animalChar), getCharacterAppearanceKey(objectChar));
  assert.notEqual(
    getCharacterAppearanceKey(humanChar),
    getCharacterAppearanceKey(customRigToCharacterConfig({ ...baseRig, mode: 'stylized-3d' }))
  );
});


test('SCENIC_ENVIRONMENT_IDS defines 10 premium scenic backgrounds and 4 seating-furniture scenes', () => {
  assert.equal(SCENIC_ENVIRONMENT_IDS.size, 10);
  const bgMap = new Map(BACKGROUND_PRESETS.map((b) => [b.id, b]));

  for (const sceneId of SCENIC_ENVIRONMENT_IDS) {
    assert.ok(bgMap.has(sceneId), `BACKGROUND_PRESETS missing scenic environment ${sceneId}`);
    assert.equal(
      bgMap.get(sceneId)?.planTier,
      'premium',
      `Scenic environment ${sceneId} must have planTier='premium'`
    );
    assert.equal(isScenicEnvironmentBackground(sceneId), true);
  }
  assert.equal(isScenicEnvironmentBackground('cartoon-studio'), false);

  assert.equal(FURNITURE_SEATING_SCENE_IDS.size, 4);
  for (const seatScene of ['village-charpai', 'bedroom-palang', 'village-chabutra', 'tea-stall']) {
    assert.equal(hasCustomSeatFurniture(seatScene), true);
  }
  assert.equal(hasCustomSeatFurniture('village-farm'), false);
});

test('PROP_PRESETS includes all 12 hand-held tools including 10 subscription-locked work tools', () => {
  const handTools = PROP_PRESETS.filter((p) => p.category === 'hand-tool');
  assert.equal(handTools.length, 12);

  const expectedHandTools = [
    'news-mic',
    'chai-cup',
    'spade-fawda',
    'sickle-hasia',
    'wood-axe',
    'hammer',
    'broom-jhadu',
    'cooking-ladle',
    'cricket-bat',
    'walking-stick',
    'doctor-kit',
    'wrench-pana',
  ];
  const ids = new Set(handTools.map((p) => p.id));
  for (const toolId of expectedHandTools) {
    assert.ok(ids.has(toolId), `Missing hand-tool prop: ${toolId}`);
  }

  for (const paidToolId of expectedHandTools.slice(2)) {
    const tool = handTools.find((p) => p.id === paidToolId);
    assert.equal(tool?.requiresSubscription, true, `Tool ${paidToolId} must require subscription`);
    assert.ok(tool?.recommendedAction, `Tool ${paidToolId} should define recommendedAction`);
  }
});

test('updateActionPose & computeCameraShotPose remain finite across all 15 actions and hideStool modes', () => {
  assert.equal(ACTION_PRESETS.length, 15);
  const workActions = ['work-dig', 'work-chop', 'work-sweep', 'work-cook', 'work-swing', 'lie-relax'];
  for (const w of workActions) {
    const preset = ACTION_PRESETS.find((a) => a.id === w);
    assert.ok(preset, `Missing action preset: ${w}`);
    assert.equal(preset.requiresSubscription, true, `Action ${w} must require subscription`);
  }

  const shots = ['closeup', 'medium', 'fullbody', 'dynamic'];
  const ratios = ['9:16', '1:1', '16:9'];

  for (const actionPreset of ACTION_PRESETS) {
    for (const hideStool of [false, true]) {
      const smoother = createActionSmoother();
      const pose = updateActionPose(smoother, actionPreset.id, 1.35, 0.72, 0.016, { hideStool });
      for (const [k, v] of Object.entries(pose)) {
        assert.ok(Number.isFinite(v), `Non-finite pose.${k} for action ${actionPreset.id}`);
      }
      if (hideStool && actionPreset.id === 'sit') {
        assert.equal(pose.stoolScale, 0, 'hideStool=true must suppress studio stool when sitting on furniture');
      }
    }

    for (const shot of shots) {
      for (const ratio of ratios) {
        const cam = computeCameraShotPose(shot, ratio, actionPreset.id, 2.1);
        assert.ok(Number.isFinite(cam.posX) && Number.isFinite(cam.posY) && Number.isFinite(cam.posZ) && Number.isFinite(cam.targetY));
      }
    }
  }
});

test('isSubscriptionActive accurately validates null, free, expired, and active paid wallets', () => {
  const now = Date.now();
  assert.equal(isSubscriptionActive(null), false);
  assert.equal(isSubscriptionActive(undefined), false);

  assert.equal(
    isSubscriptionActive({
      uid: 'u1',
      credits: 0,
      accountTier: 'free',
      planId: 'free',
      monthlyAllowance: 0,
    }),
    false
  );

  assert.equal(
    isSubscriptionActive({
      uid: 'u1',
      credits: 940,
      accountTier: 'paid',
      planId: 'monthly',
      monthlyAllowance: 1000,
      subscription: {
        planId: 'monthly',
        status: 'active',
        startedAtMs: now - 10_000,
        expiresAtMs: now + 86_400_000,
        lastPaymentId: 'pay_test',
      },
    }),
    true
  );

  assert.equal(
    isSubscriptionActive({
      uid: 'u1',
      credits: 940,
      accountTier: 'paid',
      planId: 'yearly',
      monthlyAllowance: 1000,
      subscription: {
        planId: 'yearly',
        status: 'expired',
        startedAtMs: now - 400 * 86_400_000,
        expiresAtMs: now - 1000,
        lastPaymentId: 'pay_old',
      },
    }),
    false
  );
});

test('applyAppearanceOverride preserves realOutfitId and updates appearance cache key', () => {
  const baseHuman = CHARACTERS.find((c) => c.speciesGroup === 'human');
  assert.ok(baseHuman, 'Expected at least one human character');

  const updated = applyAppearanceOverride(baseHuman, {
    realOutfitId: 'saree-drape',
    outfitColor: '#DC2626',
  });
  assert.equal(updated.realOutfitId, 'saree-drape');
  assert.notEqual(
    getCharacterAppearanceKey(baseHuman),
    getCharacterAppearanceKey(updated),
    'Appearance key must change when realOutfitId changes'
  );
});

test('All-pages copy audit confirms no legacy free-everything claims remain in UI components or SEO config', () => {
  const root = process.cwd();
  const checkedFiles = [
    'src/components/PlansView.tsx',
    'src/components/HowToUseView.tsx',
    'src/components/InfoPagesView.tsx',
    'src/components/SeoLandingPagesView.tsx',
    'src/config/seoConfig.ts',
    'index.html',
  ];

  const bannedPhrases = [
    /100%\s*free\s*unlimited/i,
    /unlimited\s*free\s*exports/i,
    /always\s*free\s*for\s*everyone/i,
  ];

  for (const rel of checkedFiles) {
    const content = fs.readFileSync(path.resolve(root, rel), 'utf8');
    for (const pattern of bannedPhrases) {
      assert.equal(
        pattern.test(content),
        false,
        `Legacy unlimited-free claim (${pattern}) still present in ${rel}`
      );
    }
  }
});

test('Option A Image-to-3D routing supports human, real 3D animal, and object cutout rigs', () => {
  const baseRig = {
    id: 'rig_opt_a',
    name: 'Test Subject',
    createdAt: Date.now(),
    species: 'human',
    mode: 'photo-3d',
    originalImageDataUrl: 'data:image/png;base64,AA==',
    faceCropDataUrl: 'data:image/png;base64,AA==',
    cutoutImageDataUrl: 'data:image/png;base64,AA==',
    subjectBox: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 },
    headBox: { x: 0.3, y: 0.15, w: 0.4, h: 0.3 },
    mouthSplitY: 0.72,
    eyeY: 0.38,
    proportions: {
      headScale: 1,
      torsoHeight: 1,
      torsoWidth: 1,
      limbThickness: 1,
      heightScale: 1,
    },
    palette: {
      skinColor: '#E0AE8E',
      hairColor: '#1E293B',
      outfitColor: '#2563EB',
      outfitAccent: '#F8FAFC',
      eyeColor: '#1E293B',
      lipColor: '#B95E60',
      cheekColor: '#F472B6',
    },
    traits: {
      gender: 'female',
      ageGroup: 'young-adult',
      hairStyle: 'long-straight',
      facialHair: 'none',
      outfitType: 'dress',
      outfitPattern: 'solid',
      sleeveStyle: 'short',
      glasses: 'none',
      headwear: 'none',
      bodyBuild: 'average',
      defaultReaction: 'funny',
      subjectKind: 'human',
      detectedRealOutfitId: 'saree-drape',
    },
  };

  // Human preserves photo-3d + detectedRealOutfitId
  assert.equal(getCustomRigSubjectKind(baseRig), 'human');
  const humanChar = customRigToCharacterConfig(baseRig);
  assert.equal(humanChar.speciesGroup, 'human');
  assert.equal(humanChar.realOutfitId, 'saree-drape');

  // Animal routes to real 3D animal rig archetype
  const animalRig = {
    ...baseRig,
    species: 'animal',
    mode: 'stylized-3d',
    traits: {
      ...baseRig.traits,
      subjectKind: 'animal',
      animalArchetype: 'dog',
      useOriginalCutout: false,
    },
  };
  assert.equal(getCustomRigSubjectKind(animalRig), 'animal');
  const animalChar = customRigToCharacterConfig(animalRig);
  assert.equal(animalChar.speciesGroup, 'animal');
  assert.equal(animalChar.archetype, 'dog');
  assert.notEqual(getCharacterAppearanceKey(humanChar), getCharacterAppearanceKey(animalChar));

  // Object routes to cutout mode (never turned into human)
  const objectRig = {
    ...baseRig,
    species: 'animal',
    traits: {
      ...baseRig.traits,
      subjectKind: 'object',
      objectLabel: 'Red Car',
      useOriginalCutout: true,
    },
  };
  assert.equal(getCustomRigSubjectKind(objectRig), 'object');
  const objectChar = customRigToCharacterConfig(objectRig);
  assert.notEqual(getCharacterAppearanceKey(animalChar), getCharacterAppearanceKey(objectChar));
  assert.notEqual(
    getCharacterAppearanceKey(humanChar),
    getCharacterAppearanceKey(customRigToCharacterConfig({ ...baseRig, mode: 'stylized-3d' }))
  );
});

test('Story Mode includes 6 drivable vehicles, 14 home/village objects, starter templates, and valid seat mounting math', () => {
  assert.equal(STAGE_OBJECT_PRESETS.length, 20);
  const vehicles = STAGE_OBJECT_PRESETS.filter((p) => p.isVehicle);
  assert.equal(vehicles.length, 6);
  const expectedVehicles = ['bike', 'scooter', 'car', 'tractor', 'auto-rickshaw', 'bicycle'];
  for (const id of expectedVehicles) {
    const v = vehicles.find((item) => item.id === id);
    assert.ok(v, `Missing vehicle preset: ${id}`);
    assert.equal(v?.seatAction, 'drive');
  }

  const nonVehicles = STAGE_OBJECT_PRESETS.filter((p) => !p.isVehicle);
  assert.equal(nonVehicles.length, 14);

  const seat = computeMountedSeatTransform({
    id: 'obj_tractor_test',
    type: 'tractor',
    x: 1.2,
    z: -0.5,
    rotationY: Math.PI / 2,
    scale: 1.0,
    driving: true,
  });
  assert.ok(Number.isFinite(seat.x) && Number.isFinite(seat.y) && Number.isFinite(seat.z));
  assert.ok(seat.y > 0.5, 'Tractor seat height should elevate character properly onto the driver seat');
  assert.ok(seat.scale > 0.5 && seat.scale < 1.0, 'Tractor seatScale should scale character cleanly onto seat');

  const carSeatBase = computeMountedSeatTransform({
    id: 'obj_car_test',
    type: 'car',
    x: 0,
    z: 0,
    rotationY: 0,
    scale: 1.0,
    driving: true,
  });
  const carSeatTuned = computeMountedSeatTransform(
    {
      id: 'obj_car_test',
      type: 'car',
      x: 0,
      z: 0,
      rotationY: 0,
      scale: 1.0,
      driving: true,
    },
    { offsetX: 0.1, offsetY: 0.08, offsetZ: -0.05, scale: 1.1 }
  );
  assert.ok(Math.abs(carSeatTuned.x - (carSeatBase.x + 0.1)) < 1e-6);
  assert.ok(Math.abs(carSeatTuned.y - (carSeatBase.y + 0.08)) < 1e-6);
  assert.ok(Math.abs(carSeatTuned.z - (carSeatBase.z - 0.05)) < 1e-6);
  assert.ok(carSeatTuned.scale > carSeatBase.scale);

  assert.ok(STORY_TEMPLATES.length >= 3);
  for (const tpl of STORY_TEMPLATES) {
    const proj = tpl.createProject();
    assert.ok(proj.scenes.length >= 1);
  }
});

