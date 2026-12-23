import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildJsDelivrUrl,
  buildRemoteCatalogFromTree,
  createModelsCatalogEngine,
  humanizeModelName,
  inferModelMetaFromPath,
  parseModelsRepoConfig,
  sanitizeManifestEntry,
} from '../server-models.mjs';

test('parseModelsRepoConfig validates owner/repo strictly and normalizes GitHub URLs', () => {
  const valid = parseModelsRepoConfig({
    GITHUB_MODELS_REPO: 'https://github.com/chillforai-droid/talk3d-models.git',
    GITHUB_MODELS_BRANCH: 'main',
    GITHUB_MODELS_PATH: '/models/',
  });
  assert.equal(valid.configured, true);
  assert.equal(valid.repo, 'chillforai-droid/talk3d-models');
  assert.equal(valid.branch, 'main');
  assert.equal(valid.pathPrefix, 'models');

  const wwwTree = parseModelsRepoConfig({
    GITHUB_MODELS_REPO: '"https://www.github.com/chillforai-droid/talk3d-models/tree/release"',
  });
  assert.equal(wwwTree.configured, true);
  assert.equal(wwwTree.repo, 'chillforai-droid/talk3d-models');
  assert.equal(wwwTree.branch, 'release');

  assert.equal(parseModelsRepoConfig({ GITHUB_MODELS_REPO: '' }).configured, false);
  assert.equal(parseModelsRepoConfig({ GITHUB_MODELS_REPO: '../evil/repo' }).configured, false);
  assert.equal(parseModelsRepoConfig({ GITHUB_MODELS_REPO: 'only-one-part' }).configured, false);

  const traversalBranch = parseModelsRepoConfig({
    GITHUB_MODELS_REPO: 'owner/repo',
    GITHUB_MODELS_BRANCH: '../../etc/passwd',
    GITHUB_MODELS_PATH: '../secret',
  });
  assert.equal(traversalBranch.branch, 'main');
  assert.equal(traversalBranch.pathPrefix, '');
});

test('buildJsDelivrUrl encodes segments safely and rejects traversal paths', () => {
  assert.equal(
    buildJsDelivrUrl('owner', 'repo', 'main', 'animals/My Chicken.glb'),
    'https://cdn.jsdelivr.net/gh/owner/repo@main/animals/My%20Chicken.glb'
  );
  assert.equal(buildJsDelivrUrl('owner', 'repo', 'main', '../escape.glb'), '');
  assert.equal(buildJsDelivrUrl('owner', 'repo', 'main', '/abs.glb'), '');
});

test('humanizeModelName and inferModelMetaFromPath detect birds, animals, and humans automatically', () => {
  assert.equal(humanizeModelName('animals/Bird_Chicken_Brown_01.glb'), 'Chicken Brown');
  assert.equal(humanizeModelName('humans/Rohan_Village_Boy_02.glb'), 'Rohan Village Boy');

  const chicken = inferModelMetaFromPath('animals/Bird_Chicken_Brown_01.glb');
  assert.equal(chicken.speciesGroup, 'animal');
  assert.equal(chicken.archetype, 'hen');

  const lion = inferModelMetaFromPath('wild/Lion_King.glb');
  assert.equal(lion.speciesGroup, 'animal');
  assert.equal(lion.archetype, 'lion');

  const woman = inferModelMetaFromPath('people/Village_Woman.glb');
  assert.equal(woman.speciesGroup, 'human');
  assert.equal(woman.archetype, 'siya');
});

test('sanitizeManifestEntry strips invalid values and allows valid metadata overrides', () => {
  const clean = sanitizeManifestEntry({
    name: 'Desi Murgi\x00',
    label: 'Hen · मुर्गी',
    species: 'animal',
    reaction: 'laughing',
    planTier: 'premium',
    featured: true,
    accentColor: '#FF4D3D',
    tags: ['Murgi', 'Comedy'],
  });
  assert.equal(clean.name, 'Desi Murgi');
  assert.equal(clean.emotionLabel, 'Hen · मुर्गी');
  assert.equal(clean.defaultReaction, 'laughing');
  assert.equal(clean.planTier, 'premium');
  assert.equal(clean.featured, true);
  assert.equal(clean.accentColor, '#FF4D3D');
  assert.deepEqual(clean.tags, ['murgi', 'comedy']);

  const bad = sanitizeManifestEntry({
    species: 'alien',
    reaction: 'explode',
    archetype: 'hacked',
    planTier: 'free-forever',
    accentColor: 'javascript:alert(1)',
  });
  assert.deepEqual(bad, {});
});

test('buildRemoteCatalogFromTree pairs GLBs with sibling thumbnails and merges optional models.json', () => {
  const config = parseModelsRepoConfig({ GITHUB_MODELS_REPO: 'chillforai-droid/talk3d-models' });
  const tree = [
    { type: 'blob', path: 'README.md' },
    { type: 'blob', path: '../bad.glb' },
    { type: 'blob', path: 'animals/Bird_Chicken_Brown_01.glb' },
    { type: 'blob', path: 'animals/Bird_Chicken_Brown_01.webp' },
    { type: 'blob', path: 'animals/Bird_Chicken_Brown_01.png' },
    { type: 'blob', path: 'humans/Teacher_Man.glb' },
  ];
  const manifest = {
    'Bird_Chicken_Brown_01.glb': {
      name: 'Rani Desi',
      label: 'Hen · देसी मुर्गी',
      featured: true,
      tags: ['desi', 'comedy'],
    },
  };

  const models = buildRemoteCatalogFromTree(tree, config, manifest);
  assert.equal(models.length, 2);

  const chicken = models[0];
  assert.equal(chicken.name, 'Rani Desi');
  assert.equal(chicken.emotionLabel, 'Hen · देसी मुर्गी');
  assert.equal(chicken.featured, true);
  assert.equal(chicken.speciesGroup, 'animal');
  assert.equal(
    chicken.glbUrl,
    'https://cdn.jsdelivr.net/gh/chillforai-droid/talk3d-models@main/animals/Bird_Chicken_Brown_01.glb'
  );
  assert.equal(
    chicken.thumbnailUrl,
    'https://cdn.jsdelivr.net/gh/chillforai-droid/talk3d-models@main/animals/Bird_Chicken_Brown_01.webp'
  );
  assert.equal(chicken.source, 'github');

  const teacher = models[1];
  assert.equal(teacher.name, 'Teacher Man');
  assert.equal(teacher.speciesGroup, 'human');
  assert.equal(teacher.thumbnailUrl, undefined);
});

test('createModelsCatalogEngine caches results, respects unconfigured env, and falls back gracefully on upstream error', async () => {
  const unconf = createModelsCatalogEngine({ env: {} });
  const empty = await unconf.getCatalog();
  assert.equal(empty.configured, false);
  assert.deepEqual(empty.models, []);

  let calls = 0;
  let shouldFail = false;
  let nowMs = 100_000;
  const engine = createModelsCatalogEngine({
    env: { GITHUB_MODELS_REPO: 'chillforai-droid/talk3d-models' },
    nowFn: () => nowMs,
    fetchImpl: async (url) => {
      calls++;
      if (shouldFail) throw new Error('GitHub down');
      if (String(url).includes('/git/trees/')) {
        return {
          ok: true,
          async json() {
            return {
              tree: [{ type: 'blob', path: 'animals/Dog_Buddy.glb' }],
            };
          },
        };
      }
      return { ok: false };
    },
  });

  const first = await engine.getCatalog();
  assert.equal(first.configured, true);
  assert.equal(first.models.length, 1);
  assert.equal(first.models[0].name, 'Dog Buddy');
  assert.equal(calls, 1);

  // Within cache TTL -> no extra fetch
  nowMs += 30_000;
  const second = await engine.getCatalog();
  assert.equal(second.models.length, 1);
  assert.equal(calls, 1);

  // Forced refresh after cooldown when GitHub errors -> returns stale cache cleanly
  shouldFail = true;
  nowMs += 20_000;
  const stale = await engine.getCatalog({ forceRefresh: true });
  assert.equal(stale.stale, true);
  assert.equal(stale.models.length, 1);
  assert.equal(calls, 2);
});

test('GitHub model catalog routes, anonymous CORS loader, and remote registry are wired everywhere', () => {
  const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
  const apiSrc = fs.readFileSync(path.resolve(process.cwd(), 'api/index.mjs'), 'utf8');
  const adapterSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/engine/gltfCharacterAdapter.ts'), 'utf8');
  const appConfigSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/config/appConfig.ts'), 'utf8');

  assert.ok(serverSrc.includes('registerModelCatalogRoutes'));
  assert.ok(apiSrc.includes('registerModelCatalogRoutes'));
  assert.ok(adapterSrc.includes("loader.setCrossOrigin('anonymous')"));
  assert.ok(appConfigSrc.includes('setRegisteredRemoteCharacters'));
  assert.ok(appConfigSrc.includes('registeredRemoteCharacters.find'));
});

test('thumbnailRenderer auto-snapshots GitHub GLB models and chicken-brown.glb without manual image uploads', async () => {
  const thumbSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/engine/thumbnailRenderer.ts'), 'utf8');
  const homeSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/HomeView.tsx'), 'utf8');

  assert.ok(thumbSrc.includes('export async function renderGlbCharacter3DSnapshot'));
  assert.ok(thumbSrc.includes('export function shouldUseGlbThumbnail'));
  assert.ok(thumbSrc.includes('computeVisibleBounds'));
  assert.ok(homeSrc.includes('renderGlbCharacter3DSnapshot'));
  assert.ok(homeSrc.includes('shouldUseGlbThumbnail'));
  assert.ok(homeSrc.includes('showExternalModels ? remoteModels : []'));
  assert.ok(homeSrc.includes('[...generatedCharacters, ...CHARACTERS]'));
  assert.ok(homeSrc.includes('id="external-glb-library"'));
});

test('buildRemoteCatalogFromTree disambiguates duplicate numbered names while keeping unique names clean', () => {
  const config = parseModelsRepoConfig({ GITHUB_MODELS_REPO: 'chillforai-droid/talk3d-models' });
  const tree = [
    { type: 'blob', path: 'human/Business_Female_01.glb' },
    { type: 'blob', path: 'human/Business_Female_02.glb' },
    { type: 'blob', path: 'human/Business_Male_01.glb' },
    { type: 'blob', path: 'human/Business_Male_02.glb' },
    { type: 'blob', path: 'human/Teacher_Man.glb' },
  ];

  const models = buildRemoteCatalogFromTree(tree, config, {});
  const namesByPath = Object.fromEntries(models.map((m) => [m.sourcePath, m.name]));

  assert.equal(namesByPath['human/Business_Female_01.glb'], 'Business Female 01');
  assert.equal(namesByPath['human/Business_Female_02.glb'], 'Business Female 02');
  assert.equal(namesByPath['human/Business_Male_01.glb'], 'Business Male 01');
  assert.equal(namesByPath['human/Business_Male_02.glb'], 'Business Male 02');
  assert.equal(namesByPath['human/Teacher_Man.glb'], 'Teacher Man');
});

test('resolveGlbBones maps Rocketbox Bip01 human facial/body bones and adapter uses upright anchors', async () => {
  const THREE = await import('three');
  const { resolveGlbBones } = await import('../src/engine/gltfCharacterAdapter.ts');

  const root = new THREE.Group();
  const boneNames = [
    'Bip01_Pelvis',
    'Bip01_Spine',
    'Bip01_Spine2',
    'Bip01_Neck',
    'Bip01_Head',
    'Bip01_MJaw',
    'Bip01_MBottomLip',
    'Bip01_MUpperLip',
    'Bip01_LMouthCorner',
    'Bip01_RMouthCorner',
    'Bip01_LEye',
    'Bip01_REye',
    'Bip01_LEyeBlinkTop',
    'Bip01_REyeBlinkTop',
    'Bip01_LInnerEyebrow',
    'Bip01_RInnerEyebrow',
    'Bip01_L_UpperArm',
    'Bip01_L_Forearm',
    'Bip01_L_Hand',
    'Bip01_R_UpperArm',
    'Bip01_R_Forearm',
    'Bip01_R_Hand',
    'Bip01_R_Finger2',
    'Bip01_L_Thigh',
    'Bip01_L_Calf',
    'Bip01_R_Thigh',
    'Bip01_R_Calf',
  ];
  for (const name of boneNames) {
    const bone = new THREE.Bone();
    bone.name = name;
    root.add(bone);
  }
  root.updateMatrixWorld(true);

  const bones = resolveGlbBones(root);
  assert.equal(bones.jaw?.node.name, 'Bip01_MJaw');
  assert.equal(bones.bottomLip?.node.name, 'Bip01_MBottomLip');
  assert.equal(bones.upperLip?.node.name, 'Bip01_MUpperLip');
  assert.equal(bones.leftMouthCorner?.node.name, 'Bip01_LMouthCorner');
  assert.equal(bones.rightMouthCorner?.node.name, 'Bip01_RMouthCorner');
  assert.equal(bones.leftEye?.node.name, 'Bip01_LEye');
  assert.equal(bones.rightEye?.node.name, 'Bip01_REye');
  assert.equal(bones.leftEyeBlinkTop?.node.name, 'Bip01_LEyeBlinkTop');
  assert.equal(bones.rightEyeBlinkTop?.node.name, 'Bip01_REyeBlinkTop');
  assert.equal(bones.leftInnerBrow?.node.name, 'Bip01_LInnerEyebrow');
  assert.equal(bones.rightInnerBrow?.node.name, 'Bip01_RInnerEyebrow');
  assert.equal(bones.leftArm?.node.name, 'Bip01_L_UpperArm');
  assert.equal(bones.rightHand?.node.name, 'Bip01_R_Hand');
  assert.equal(bones.rightFinger?.node.name, 'Bip01_R_Finger2');
  assert.equal(bones.leftUpLeg?.node.name, 'Bip01_L_Thigh');
  assert.equal(bones.leftLowLeg?.node.name, 'Bip01_L_Calf');

  const adapterSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/engine/gltfCharacterAdapter.ts'), 'utf8');
  assert.ok(adapterSrc.includes('GlbHeadPropAnchor'));
  assert.ok(adapterSrc.includes('GlbRightHandPropAnchor'));
  assert.ok(adapterSrc.includes('applyBoneAdditivePos'));
  assert.ok(adapterSrc.includes('HAND_HOLD_POSES'));
});

