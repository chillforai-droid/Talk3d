/**
 * TALK3D Auto-Sync GitHub 3D Model Repository Catalog Engine.
 *
 * Reads .glb 3D characters directly from a public (or token-authorized) GitHub repo
 * via the GitHub Trees API and serves them over jsDelivr CDN with zero code edits.
 *
 * Env vars (server-side only):
 *   GITHUB_MODELS_REPO="owner/repo"        (required to enable auto-sync)
 *   GITHUB_MODELS_BRANCH="main"            (optional, default: "main")
 *   GITHUB_MODELS_PATH=""                  (optional subfolder filter, e.g. "models")
 *   GITHUB_MODELS_TOKEN=""                 (optional read-only token for higher rate limit)
 */

const REPO_RX = /^[A-Za-z0-9_.-]{1,64}\/[A-Za-z0-9_.-]{1,100}$/;
const BRANCH_RX = /^[A-Za-z0-9._/-]{1,64}$/;
const SAFE_PATH_PREFIX_RX = /^[A-Za-z0-9._/-]{0,120}$/;
const SAFE_ID_RX = /[^a-z0-9-]+/g;
const HEX_COLOR_RX = /^#[0-9a-fA-F]{6}$/;

const MAX_REMOTE_MODELS = 250;
const CACHE_TTL_MS = 5 * 60 * 1000;
const REFRESH_COOLDOWN_MS = 15 * 1000;
const UPSTREAM_TIMEOUT_MS = 8000;

const IMAGE_EXTS = ['.webp', '.png', '.jpg', '.jpeg'];

const VALID_REACTIONS = new Set([
  'funny',
  'sad',
  'laughing',
  'crying',
  'angry',
  'love',
  'shocked',
  'scared',
  'party',
  'sleepy',
]);

const VALID_ARCHETYPES = new Set([
  'rooster',
  'hen',
  'goat',
  'parrot',
  'mouse',
  'cat',
  'cow',
  'dog',
  'monkey',
  'lion',
  'elephant',
  'frog',
  'snake',
  'boy',
  'girl',
  'man',
  'woman',
  'oldman',
  'oldwoman',
  'kid',
  'aarav',
  'siya',
  'bablu',
  'dadaji',
  'rudra',
]);

const ANIMAL_RULES = [
  { rx: /\b(chicken|hen|murgi|chicks?)\b/i, archetype: 'hen', label: 'Bird · मुर्गी', accent: '#EA580C', backdrop: 'linear-gradient(155deg, #2B180E 0%, #9A3412 54%, #F59E0B 100%)' },
  { rx: /\b(rooster|cock|murga)\b/i, archetype: 'rooster', label: 'Bird · मुर्गा', accent: '#DC2626', backdrop: 'linear-gradient(155deg, #2D120D 0%, #991B1B 52%, #EA580C 100%)' },
  { rx: /\b(parrot|tota|bird|duck|eagle|crow|pigeon|owl|sparrow|peacock|flamingo|penguin|swan|turkey)\b/i, archetype: 'parrot', label: 'Bird · पक्षी', accent: '#16A34A', backdrop: 'linear-gradient(155deg, #0D2818 0%, #166534 52%, #22C55E 100%)' },
  { rx: /\b(dog|puppy|wolf|fox|corgi|pug|hound|husky|shiba)\b/i, archetype: 'dog', label: 'Animal · कुत्ता', accent: '#B45309', backdrop: 'linear-gradient(155deg, #271A0E 0%, #92400E 54%, #D97706 100%)' },
  { rx: /\b(cat|kitten|tiger|leopard|panther|cheetah)\b/i, archetype: 'cat', label: 'Animal · बिल्ली', accent: '#7C3AED', backdrop: 'linear-gradient(155deg, #1E132F 0%, #5B21B6 54%, #8B5CF6 100%)' },
  { rx: /\b(lion|simba|sher)\b/i, archetype: 'lion', label: 'Animal · शेर', accent: '#D97706', backdrop: 'linear-gradient(155deg, #2A1606 0%, #B45309 54%, #F59E0B 100%)' },
  { rx: /\b(cow|bull|buffalo|ox|calf|deer|elk|horse|zebra|giraffe|camel)\b/i, archetype: 'cow', label: 'Animal · पशु', accent: '#0F766E', backdrop: 'linear-gradient(155deg, #0E2221 0%, #115E59 54%, #14B8A6 100%)' },
  { rx: /\b(goat|sheep|lamb|bakri|ram)\b/i, archetype: 'goat', label: 'Animal · बकरी', accent: '#A16207', backdrop: 'linear-gradient(155deg, #1E2920 0%, #3F6212 52%, #65A30D 100%)' },
  { rx: /\b(elephant|hathi|rhino|hippo)\b/i, archetype: 'elephant', label: 'Animal · हाथी', accent: '#475569', backdrop: 'linear-gradient(155deg, #0F172A 0%, #334155 54%, #64748B 100%)' },
  { rx: /\b(monkey|ape|gorilla|chimp|bandar)\b/i, archetype: 'monkey', label: 'Animal · बंदर', accent: '#92400E', backdrop: 'linear-gradient(155deg, #26140A 0%, #78350F 54%, #B45309 100%)' },
  { rx: /\b(mouse|rat|rabbit|bunny|squirrel|hamster|panda|bear|koala|pig|hog|boar)\b/i, archetype: 'mouse', label: 'Animal · जानवर', accent: '#6366F1', backdrop: 'linear-gradient(155deg, #18172E 0%, #3730A3 54%, #6366F1 100%)' },
  { rx: /\b(frog|toad|turtle|croc|alligator|lizard|gecko|dino|dinosaur|dragon)\b/i, archetype: 'frog', label: 'Animal · जीव', accent: '#15803D', backdrop: 'linear-gradient(155deg, #0B2618 0%, #15803D 54%, #4ADE80 100%)' },
  { rx: /\b(snake|cobra|python|viper|eel|fish|shark|dolphin|whale|octopus|crab|shrimp)\b/i, archetype: 'snake', label: 'Animal · जीव', accent: '#0284C7', backdrop: 'linear-gradient(155deg, #0C1E2E 0%, #0369A1 54%, #38BDF8 100%)' },
  { rx: /\b(animal|wildlife|pet|creature|beast|farm|jungle|insect|bug|bee|butterfly|spider)\b/i, archetype: 'dog', label: 'Animal · 3D GLB', accent: '#0D9488', backdrop: 'linear-gradient(155deg, #0C2523 0%, #0F766E 54%, #2DD4BF 100%)' },
];

const FEMALE_HINT_RX = /\b(girl|woman|women|female|lady|queen|princess|mom|mother|sister|didi|aunt|bride|she)\b/i;
const ELDER_HINT_RX = /\b(old|elder|grandpa|grandma|dadaji|dadiji|nana|nani|baba|wizard|sage|rishi)\b/i;

function isSafeRelativePath(relPath) {
  if (typeof relPath !== 'string' || !relPath || relPath.length > 240) return false;
  if (relPath.startsWith('/') || relPath.includes('\\') || relPath.includes('\0')) return false;
  if (relPath.includes('..')) return false;
  return true;
}

export function parseModelsRepoConfig(env = process.env) {
  let rawRepo = String(env.GITHUB_MODELS_REPO || '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .trim();

  let urlBranch = '';
  const urlMatch = rawRepo.match(
    /^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]{1,64}\/[A-Za-z0-9_.-]{1,100})(?:\/tree\/([^/?#]+))?(?:[/?#].*)?$/i
  );
  if (urlMatch) {
    rawRepo = urlMatch[1];
    if (urlMatch[2]) {
      urlBranch = decodeURIComponent(urlMatch[2]);
    }
  }
  rawRepo = rawRepo.replace(/\.git$/i, '').replace(/\/+$/, '');

  if (!REPO_RX.test(rawRepo)) {
    return {
      configured: false,
      repo: '',
      owner: '',
      name: '',
      branch: 'main',
      pathPrefix: '',
      token: '',
    };
  }
  const [owner, name] = rawRepo.split('/');
  const explicitBranch = String(env.GITHUB_MODELS_BRANCH || '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .replace(/^\/+|\/+$/g, '');
  const rawBranch = explicitBranch || urlBranch || 'main';
  const branch = BRANCH_RX.test(rawBranch) && !rawBranch.includes('..') ? rawBranch : 'main';

  const rawPrefix = String(env.GITHUB_MODELS_PATH || '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .replace(/^\/+|\/+$/g, '');
  const pathPrefix =
    SAFE_PATH_PREFIX_RX.test(rawPrefix) && !rawPrefix.includes('..') ? rawPrefix : '';

  const token = String(env.GITHUB_MODELS_TOKEN || '').trim();
  return {
    configured: true,
    repo: `${owner}/${name}`,
    owner,
    name,
    branch,
    pathPrefix,
    token,
  };
}

export function buildJsDelivrUrl(owner, repo, branch, filePath) {
  if (!isSafeRelativePath(filePath)) return '';
  const encodedPath = filePath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const encodedBranch = branch
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  return `https://cdn.jsdelivr.net/gh/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}@${encodedBranch}/${encodedPath}`;
}

export function humanizeModelName(filePath) {
  const base = filePath.split('/').pop() || 'Model';
  const withoutExt = base.replace(/\.glb$/i, '');
  const cleaned = withoutExt
    .replace(/^(bird|animal|human|char|character|model|avatar)[_\s-]+/i, '')
    .replace(/[_\s-]+(\d{1,3}|v\d+|low|high|rigged|opt|meshopt)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();

  const source = cleaned || withoutExt.replace(/[_-]+/g, ' ').trim() || '3D Character';
  return source
    .split(' ')
    .slice(0, 4)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function makeModelId(filePath) {
  const slug = filePath
    .replace(/\.glb$/i, '')
    .toLowerCase()
    .replace(SAFE_ID_RX, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  return `gh-${slug || 'model'}`;
}

export function inferModelMetaFromPath(filePath) {
  const hay = filePath.replace(/[_/.-]+/g, ' ');
  const name = humanizeModelName(filePath);

  for (const rule of ANIMAL_RULES) {
    if (rule.rx.test(hay)) {
      return {
        name,
        speciesGroup: 'animal',
        archetype: rule.archetype,
        emotionLabel: rule.label,
        accentColor: rule.accent,
        stageBackdrop: rule.backdrop,
        defaultReaction: 'funny',
        keywords: hay
          .toLowerCase()
          .split(/\s+/)
          .filter((w) => w.length >= 2)
          .slice(0, 12),
      };
    }
  }

  const isFemale = FEMALE_HINT_RX.test(hay);
  const isElder = ELDER_HINT_RX.test(hay);
  const archetype = isElder ? 'dadaji' : isFemale ? 'siya' : 'aarav';
  return {
    name,
    speciesGroup: 'human',
    archetype,
    emotionLabel: isElder ? 'Elder · 3D GLB' : isFemale ? 'Female · 3D GLB' : 'Human · 3D GLB',
    accentColor: isFemale ? '#DB2777' : isElder ? '#D97706' : '#2563EB',
    stageBackdrop: isFemale
      ? 'linear-gradient(155deg, #2B1020 0%, #9D174D 54%, #EC4899 100%)'
      : isElder
        ? 'linear-gradient(155deg, #291808 0%, #92400E 54%, #F59E0B 100%)'
        : 'linear-gradient(155deg, #0F172A 0%, #1E3A8A 54%, #3B82F6 100%)',
    defaultReaction: 'funny',
    keywords: hay
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 2)
      .slice(0, 12),
  };
}

function sanitizeText(val, maxLen) {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, maxLen);
}

export function sanitizeManifestEntry(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  const name = sanitizeText(raw.name, 48);
  if (name) out.name = name;
  const label = sanitizeText(raw.label ?? raw.emotionLabel, 48);
  if (label) out.emotionLabel = label;
  const tagline = sanitizeText(raw.tagline, 140);
  if (tagline) out.tagline = tagline;
  const description = sanitizeText(raw.description, 260);
  if (description) out.description = description;
  if (raw.species === 'animal' || raw.species === 'human' || raw.speciesGroup === 'animal' || raw.speciesGroup === 'human') {
    out.speciesGroup = raw.species ?? raw.speciesGroup;
  }
  if (typeof raw.archetype === 'string' && VALID_ARCHETYPES.has(raw.archetype)) {
    out.archetype = raw.archetype;
  }
  if (typeof raw.reaction === 'string' && VALID_REACTIONS.has(raw.reaction)) {
    out.defaultReaction = raw.reaction;
  }
  if (raw.planTier === 'free' || raw.planTier === 'premium') {
    out.planTier = raw.planTier;
  }
  if (typeof raw.featured === 'boolean') {
    out.featured = raw.featured;
  }
  if (typeof raw.accentColor === 'string' && HEX_COLOR_RX.test(raw.accentColor.trim())) {
    out.accentColor = raw.accentColor.trim();
  }
  if (Array.isArray(raw.tags)) {
    out.tags = raw.tags
      .filter((t) => typeof t === 'string')
      .map((t) => sanitizeText(t, 32).toLowerCase())
      .filter(Boolean)
      .slice(0, 16);
  }
  return out;
}

export function buildRemoteCatalogFromTree(treeItems, config, manifestMap = {}) {
  if (!Array.isArray(treeItems) || !config?.configured) return [];

  const prefix = config.pathPrefix ? `${config.pathPrefix}/` : '';
  const imageByBase = new Map();
  const glbPaths = [];

  for (const item of treeItems) {
    if (!item || item.type !== 'blob' || typeof item.path !== 'string') continue;
    const p = item.path;
    if (!isSafeRelativePath(p)) continue;
    if (prefix && !p.startsWith(prefix)) continue;

    const lower = p.toLowerCase();
    if (lower.endsWith('.glb')) {
      glbPaths.push(p);
    } else {
      const matchedImgExt = IMAGE_EXTS.find((ext) => lower.endsWith(ext));
      if (matchedImgExt) {
        const key = p.slice(0, -matchedImgExt.length).toLowerCase();
        // Prefer .webp over .png over .jpg if multiple exist
        const prev = imageByBase.get(key);
        const rank = IMAGE_EXTS.indexOf(matchedImgExt);
        if (!prev || rank < prev.rank) {
          imageByBase.set(key, { path: p, rank });
        }
      }
    }
  }

  glbPaths.sort((a, b) => a.localeCompare(b));

  const safeManifest = manifestMap && typeof manifestMap === 'object' ? manifestMap : {};
  const models = [];

  for (const glbPath of glbPaths.slice(0, MAX_REMOTE_MODELS)) {
    const fileName = glbPath.split('/').pop() || glbPath;
    const relNoPrefix = prefix ? glbPath.slice(prefix.length) : glbPath;
    const rawOverride =
      safeManifest[glbPath] ?? safeManifest[relNoPrefix] ?? safeManifest[fileName] ?? null;
    const override = sanitizeManifestEntry(rawOverride) || {};

    const inferred = inferModelMetaFromPath(relNoPrefix);
    const glbUrl = buildJsDelivrUrl(config.owner, config.name, config.branch, glbPath);
    if (!glbUrl) continue;

    const baseLower = glbPath.slice(0, -4).toLowerCase();
    const thumbEntry = imageByBase.get(baseLower);
    const thumbnailUrl = thumbEntry
      ? buildJsDelivrUrl(config.owner, config.name, config.branch, thumbEntry.path)
      : undefined;

    const mergedKeywords = Array.from(
      new Set([
        ...inferred.keywords,
        ...(override.tags || []),
        'glb',
        '3d',
        'github',
        'auto',
      ])
    ).slice(0, 20);

    models.push({
      id: makeModelId(glbPath),
      name: override.name || inferred.name,
      emotion: 'funny',
      defaultReaction: override.defaultReaction || inferred.defaultReaction,
      archetype: override.archetype || inferred.archetype,
      speciesGroup: override.speciesGroup || inferred.speciesGroup,
      emotionLabel: override.emotionLabel || inferred.emotionLabel,
      tagline:
        override.tagline ||
        `Auto-synced 3D GLB character (${fileName}) with voice lip-sync, actions & reactions`,
      description:
        override.description ||
        `Live 3D GLB model loaded directly from GitHub (${config.repo}/${glbPath}). Supports talking lip-sync, actions, reactions, props, Story Mode, and export.`,
      featured: override.featured ?? false,
      planTier: override.planTier ?? 'free',
      accentColor: override.accentColor || inferred.accentColor,
      stageBackdrop: inferred.stageBackdrop,
      skinColor: '#E5B887',
      outfitColor: override.accentColor || inferred.accentColor,
      outfitAccent: '#F8FAFC',
      hairColor: '#1E293B',
      eyeColor: '#1E293B',
      cheekColor: '#FB7185',
      searchKeywords: mergedKeywords,
      glbUrl,
      ...(thumbnailUrl ? { thumbnailUrl } : {}),
      source: 'github',
      sourcePath: glbPath,
      _hasExplicitName: Boolean(override.name),
      _fileName: fileName,
    });
  }

  // Disambiguate duplicate humanized names (e.g. Business_Female_01..04.glb)
  // without altering humanizeModelName() for unique filenames.
  const nameCounts = new Map();
  for (const m of models) {
    const key = String(m.name || '').trim().toLowerCase();
    nameCounts.set(key, (nameCounts.get(key) || 0) + 1);
  }
  const usedNames = new Set();
  const fallbackSeq = new Map();
  for (const m of models) {
    const key = String(m.name || '').trim().toLowerCase();
    if (!m._hasExplicitName && (nameCounts.get(key) || 0) > 1) {
      const baseFile = String(m._fileName || '').replace(/\.glb$/i, '');
      const suffixMatch = baseFile.match(/(?:[\s_-]|^)(\d{1,3})$/);
      let candidate = '';
      if (suffixMatch) {
        candidate = `${m.name} ${suffixMatch[1]}`;
      }
      if (!candidate || usedNames.has(candidate.toLowerCase())) {
        let seq = (fallbackSeq.get(key) || 0) + 1;
        while (usedNames.has(`${m.name} ${seq}`.toLowerCase())) {
          seq++;
        }
        fallbackSeq.set(key, seq);
        candidate = `${m.name} ${seq}`;
      }
      m.name = candidate;
    }
    usedNames.add(String(m.name || '').trim().toLowerCase());
    delete m._hasExplicitName;
    delete m._fileName;
  }

  return models;
}

export function createModelsCatalogEngine(options = {}) {
  const fetchFn = options.fetchImpl || globalThis.fetch;
  const env = options.env || process.env;
  const nowFn = options.nowFn || (() => Date.now());

  let cached = null;
  let lastFetchMs = 0;
  let lastRepoKey = '';
  let inFlight = null;

  async function fetchFromGitHub(config) {
    const headers = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'TALK3D-Model-Catalog/1.0',
    };
    if (config.token) {
      headers.Authorization = `Bearer ${config.token}`;
    }

    const treeUrl =
      `https://api.github.com/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.name)}` +
      `/git/trees/${encodeURIComponent(config.branch)}?recursive=1`;

    const treeRes = await fetchFn(treeUrl, {
      headers,
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    if (!treeRes.ok) {
      throw new Error(`GitHub API returned HTTP ${treeRes.status}`);
    }

    const treeData = await treeRes.json();
    const treeItems = Array.isArray(treeData?.tree) ? treeData.tree : [];

    // Optional manifest: only fetch if models.json actually exists in tree!
    let manifestMap = {};
    const manifestCandidate = treeItems.find(
      (item) =>
        item &&
        item.type === 'blob' &&
        (item.path === 'models.json' ||
          (config.pathPrefix && item.path === `${config.pathPrefix}/models.json`))
    );
    if (manifestCandidate && isSafeRelativePath(manifestCandidate.path)) {
      try {
        const rawPath = manifestCandidate.path
          .split('/')
          .map((s) => encodeURIComponent(s))
          .join('/');
        const branchPath = config.branch
          .split('/')
          .map((s) => encodeURIComponent(s))
          .join('/');
        const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.name)}/${branchPath}/${rawPath}`;
        const mRes = await fetchFn(rawUrl, {
          headers: config.token ? { Authorization: `Bearer ${config.token}` } : {},
          signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
        });
        if (mRes.ok) {
          const parsed = await mRes.json();
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            manifestMap = parsed;
          }
        }
      } catch {
        // Manifest is strictly optional; fall back to filename auto-detection.
      }
    }

    const models = buildRemoteCatalogFromTree(treeItems, config, manifestMap);
    return {
      configured: true,
      repo: config.repo,
      branch: config.branch,
      models,
      syncedAt: new Date(nowFn()).toISOString(),
    };
  }

  async function getCatalog({ forceRefresh = false } = {}) {
    const config = parseModelsRepoConfig(env);
    if (!config.configured) {
      return {
        configured: false,
        repo: '',
        branch: '',
        models: [],
        syncedAt: null,
      };
    }

    const repoKey = `${config.repo}@${config.branch}:${config.pathPrefix}`;
    const now = nowFn();
    const age = now - lastFetchMs;

    if (cached && lastRepoKey === repoKey) {
      if (!forceRefresh && age < CACHE_TTL_MS) {
        return cached;
      }
      if (forceRefresh && age < REFRESH_COOLDOWN_MS) {
        return cached;
      }
    }

    if (inFlight && lastRepoKey === repoKey) {
      return inFlight;
    }

    lastRepoKey = repoKey;
    inFlight = fetchFromGitHub(config)
      .then((result) => {
        cached = result;
        lastFetchMs = nowFn();
        return result;
      })
      .catch((err) => {
        console.warn('[models-catalog] GitHub sync error:', err instanceof Error ? err.message : String(err));
        if (cached && lastRepoKey === repoKey) {
          return { ...cached, stale: true };
        }
        return {
          configured: true,
          repo: config.repo,
          branch: config.branch,
          models: [],
          syncedAt: null,
          error: 'Could not sync models from GitHub right now.',
        };
      })
      .finally(() => {
        inFlight = null;
      });

    return inFlight;
  }

  return { getCatalog };
}

export function registerModelCatalogRoutes(app, engine) {
  app.get('/api/models/catalog', async (req, res) => {
    try {
      const forceRefresh = req.query?.refresh === '1' || req.query?.refresh === 'true';
      const data = await engine.getCatalog({ forceRefresh });
      if (forceRefresh || !data.configured || data.error) {
        res.setHeader('Cache-Control', 'no-store');
      } else {
        res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
      }
      res.status(200).json(data);
    } catch {
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json({
        configured: false,
        repo: '',
        branch: '',
        models: [],
        syncedAt: null,
      });
    }
  });
}
