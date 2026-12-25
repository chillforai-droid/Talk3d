import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  Heart,
  Mic,
  Search,
  Check,
  Upload,
  Users,
  Wand2,
  Trash2,
  Crown,
  Film,
  RefreshCw,
  Play,
  FolderOpen,
  FileText,
  ArrowRight,
  Sliders,
  ChevronDown,
  Package,
} from 'lucide-react';
import {
  APP_CONFIG,
  CHARACTERS,
  customRigToCharacterConfig,
  EMOTION_CATEGORIES,
  getBackgroundById,
  getCharacterAppearanceKey,
  getReactionPreset,
  REACTION_PRESETS,
} from '../config/appConfig';
import type { CharacterConfig, CharacterFilterId, CustomRigModel, ReactionType } from '../types/talk3d';

const TalkingStage3D = lazy(() =>
  import('./TalkingStage3D').then((m) => ({ default: m.TalkingStage3D }))
);

const THUMBNAIL_SNAPSHOT_CACHE = new Map<string, string>();
const GLB_THUMB_STORAGE_PREFIX = 'talk3d:glb-thumb-v1:';

function readCachedGlbThumbSync(c: CharacterConfig): string | null {
  if (!c.glbUrl || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${GLB_THUMB_STORAGE_PREFIX}${c.id}|${c.glbUrl}`);
    return raw && raw.startsWith('data:image/') ? raw : null;
  } catch {
    return null;
  }
}

interface HomeViewProps {
  selectedCharacter: CharacterConfig;
  selectedReaction: ReactionType;
  favoriteIds: string[];
  recentIds: string[];
  customModels?: CustomRigModel[];
  generatedCharacters?: CharacterConfig[];
  remoteModels?: CharacterConfig[];
  remoteModelsConfigured?: boolean;
  syncingRemoteModels?: boolean;
  onRefreshRemoteModels?: () => void;
  isSubscribed?: boolean;
  onOpenPlans?: () => void;
  onSelectCharacter: (char: CharacterConfig) => void;
  onSelectReaction: (reaction: ReactionType) => void;
  onStartRecordingForCharacter: (char: CharacterConfig) => void;
  onUploadAudioForCharacter: (char: CharacterConfig, file: File) => void;
  onStartDuetWithPartner: (partner: CharacterConfig) => void;
  onToggleFavorite: (charId: string) => void;
  onOpenImageTo3d?: () => void;
  onOpenMotionMimic?: () => void;
  onOpenCharacterCreator?: (mode?: 'existing' | 'create') => void;
  onOpenDemo?: () => void;
  onOpenTextToVideo?: (char: CharacterConfig) => void;
  onOpenDashboard?: () => void;
  onDeleteCustomModel?: (modelId: string) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  selectedCharacter,
  selectedReaction,
  favoriteIds,
  recentIds,
  customModels = [],
  generatedCharacters = [],
  remoteModels = [],
  remoteModelsConfigured = false,
  syncingRemoteModels = false,
  onRefreshRemoteModels,
  isSubscribed = false,
  onOpenPlans,
  onSelectCharacter,
  onSelectReaction,
  onStartRecordingForCharacter,
  onUploadAudioForCharacter,
  onStartDuetWithPartner,
  onToggleFavorite,
  onOpenImageTo3d,
  onOpenMotionMimic,
  onOpenCharacterCreator,
  onOpenDemo,
  onOpenTextToVideo,
  onOpenDashboard,
  onDeleteCustomModel,
}) => {
  const [activeCategory, setActiveCategory] = useState<CharacterFilterId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showExternalModels, setShowExternalModels] = useState(false);
  const [externalSearchQuery, setExternalSearchQuery] = useState('');
  const [snapshots, setSnapshots] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const c of [...CHARACTERS, ...remoteModels]) {
      const mem = THUMBNAIL_SNAPSHOT_CACHE.get(getCharacterAppearanceKey(c));
      if (mem) {
        initial[c.id] = mem;
      } else if (c.glbUrl) {
        const persisted = readCachedGlbThumbSync(c);
        if (persisted) {
          THUMBNAIL_SNAPSHOT_CACHE.set(getCharacterAppearanceKey(c), persisted);
          initial[c.id] = persisted;
        }
      }
    }
    return initial;
  });
  const [glbThumbFailed, setGlbThumbFailed] = useState<Record<string, boolean>>({});
  const activeRunRef = useRef(0);

  const customCharacters = useMemo(
    () => customModels.map(customRigToCharacterConfig),
    [customModels]
  );

  // Lazy, idle-scheduled 3D WebGL snapshot queue.
  // 1. Dynamically imports thumbnailRenderer so Three.js never blocks initial page load.
  // 2. Prioritizes persisted localStorage hits (0ms, 0 KB) and built-in TALK3D cartoon characters.
  //    GitHub-imported remoteModels are only snapshotted when the user opens the External GLB Library.
  // 3. Yields between renders with setTimeout so scrolling & taps stay responsive on mobile.
  useEffect(() => {
    const runId = ++activeRunRef.current;
    const allChars = [
      ...generatedCharacters,
      ...customCharacters,
      ...CHARACTERS,
      ...(showExternalModels ? remoteModels : []),
    ];
    const cachedBatch: Record<string, string> = {};
    const pendingChars: CharacterConfig[] = [];

    for (const c of allChars) {
      if (c.thumbnailUrl) continue;
      const cacheKey = getCharacterAppearanceKey(c);
      const hit = THUMBNAIL_SNAPSHOT_CACHE.get(cacheKey) || readCachedGlbThumbSync(c);
      if (hit) {
        THUMBNAIL_SNAPSHOT_CACHE.set(cacheKey, hit);
        cachedBatch[c.id] = hit;
      } else {
        pendingChars.push(c);
      }
    }

    if (Object.keys(cachedBatch).length > 0) {
      setSnapshots((prev) => ({ ...prev, ...cachedBatch }));
    }
    if (pendingChars.length === 0) return;

    let cancelled = false;
    let timerId = 0;
    let idleId = 0;
    let disposeFn: (() => void) | null = null;

    const scheduleIdle = (cb: () => void) => {
      const win = window as Window & {
        requestIdleCallback?: (fn: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      };
      if (typeof win.requestIdleCallback === 'function') {
        idleId = win.requestIdleCallback(cb, { timeout: 1400 });
      } else {
        timerId = window.setTimeout(cb, 750);
      }
    };

    const startQueue = async () => {
      if (cancelled || runId !== activeRunRef.current) return;
      const thumbMod = await import('../engine/thumbnailRenderer');
      if (cancelled || runId !== activeRunRef.current) return;

      const {
        disposeThumbnailRenderer,
        renderCharacter3DSnapshot,
        renderGlbCharacter3DSnapshot,
        shouldUseGlbThumbnail,
      } = thumbMod;
      disposeFn = disposeThumbnailRenderer;

      const glbQueue = pendingChars.filter((c) => shouldUseGlbThumbnail(c));
      const proceduralQueue = pendingChars.filter((c) => !shouldUseGlbThumbnail(c));

      // Render real GLB models first (Chicken White, Rani, any GitHub GLB)
      for (const c of glbQueue) {
        if (cancelled || runId !== activeRunRef.current) return;
        const url = await renderGlbCharacter3DSnapshot(c);
        if (cancelled || runId !== activeRunRef.current) return;
        if (url) {
          THUMBNAIL_SNAPSHOT_CACHE.set(getCharacterAppearanceKey(c), url);
          setSnapshots((prev) => ({ ...prev, [c.id]: url }));
        } else {
          setGlbThumbFailed((prev) => ({ ...prev, [c.id]: true }));
        }
        await new Promise<void>((resolve) => {
          timerId = window.setTimeout(resolve, 40);
        });
      }

      // Yielded 1-by-1 procedural portrait queue so mobile UI never freezes
      for (let i = 0; i < proceduralQueue.length; i++) {
        if (cancelled || runId !== activeRunRef.current) return;
        const c = proceduralQueue[i];
        const url = renderCharacter3DSnapshot(c);
        if (url) {
          THUMBNAIL_SNAPSHOT_CACHE.set(getCharacterAppearanceKey(c), url);
          setSnapshots((prev) => ({ ...prev, [c.id]: url }));
        }
        await new Promise<void>((resolve) => {
          timerId = window.setTimeout(resolve, 28);
        });
      }

      if (!cancelled && runId === activeRunRef.current) {
        disposeThumbnailRenderer();
      }
    };

    scheduleIdle(() => {
      void startQueue();
    });

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      const win = window as Window & { cancelIdleCallback?: (id: number) => void };
      if (idleId && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleId);
      }
      // Only force-dispose WebGL context when component actually unmounts, not on mid-flight remoteModels updates
      if (runId === activeRunRef.current && disposeFn) {
        disposeFn();
      }
    };
  }, [customCharacters, generatedCharacters, remoteModels, showExternalModels]);

  const libraryCharacters = useMemo(
    () => [...generatedCharacters, ...CHARACTERS],
    [generatedCharacters]
  );

  const filteredExternalModels = useMemo(() => {
    const q = externalSearchQuery.trim().toLowerCase();
    if (!q) return remoteModels;
    return remoteModels.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.emotionLabel.toLowerCase().includes(q) ||
        c.tagline.toLowerCase().includes(q) ||
        (c.searchKeywords ?? []).some((kw) => kw.toLowerCase().includes(q))
    );
  }, [remoteModels, externalSearchQuery]);

  const filteredCharacters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return libraryCharacters.filter((c) => {
      const species = c.speciesGroup ?? 'human';
      const matchesCat =
        activeCategory === 'all' ||
        (activeCategory === 'favorites' && favoriteIds.includes(c.id)) ||
        (activeCategory === 'style-stars' && c.archetype.startsWith('studio-')) ||
        (activeCategory === 'animal' && species === 'animal') ||
        (activeCategory === 'human' && species === 'human') ||
        c.archetype === activeCategory ||
        c.emotion === activeCategory;
      const matchesQuery =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.emotionLabel.toLowerCase().includes(q) ||
        c.tagline.toLowerCase().includes(q) ||
        (c.searchKeywords ?? []).some((kw) => kw.toLowerCase().includes(q));
      return matchesCat && matchesQuery;
    });
  }, [libraryCharacters, activeCategory, searchQuery]);

  const recentCharacters = useMemo(
    () =>
      recentIds
        .map((id) => libraryCharacters.find((c) => c.id === id))
        .filter((c): c is CharacterConfig => Boolean(c)),
    [libraryCharacters, recentIds]
  );

  const featuredCharacters = useMemo(
    () => libraryCharacters.filter((c) => c.featured),
    [libraryCharacters]
  );
  const activeReactionInfo = useMemo(() => getReactionPreset(selectedReaction), [selectedReaction]);

  const heroBg = useMemo(() => {
    if (selectedReaction === 'sad' || selectedReaction === 'crying' || selectedReaction === 'sleepy') {
      return getBackgroundById('sad-rain');
    }
    if (selectedReaction === 'funny' || selectedReaction === 'laughing' || selectedReaction === 'party') {
      return getBackgroundById('funny-pop');
    }
    if (selectedReaction === 'love') return getBackgroundById('romantic-dream');
    if (selectedReaction === 'angry') return getBackgroundById('gradient-sunset');
    return getBackgroundById('cartoon-studio');
  }, [selectedReaction]);

  return (
    <div className="relative overflow-x-clip">
      {/* Ambient Hero Background Glow (Light & Dark tuned separately) */}
      <div className="t3d-hero-glow pointer-events-none absolute inset-x-0 top-0 h-[560px]" aria-hidden="true" />

      <div className="relative mx-auto w-full max-w-7xl px-3 pt-5 pb-24 sm:px-6 sm:pt-8 lg:px-8 lg:pb-16">
        {/* SECTION 2: Hero Split — Headline + CTAs + Live Interactive 3D Character */}
        <section className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10">
          <div className="flex flex-col justify-center lg:col-span-6">
            <h1
              className="text-3xl font-extrabold leading-[1.1] tracking-tight text-slate-900 sm:text-5xl xl:text-[54px] dark:text-white"
              style={{ textWrap: 'balance' }}
            >
              Create Talking{' '}
              <span className="bg-gradient-to-r from-[#7C3AED] via-[#6366F1] to-[#2563EB] bg-clip-text text-transparent">
                3D Characters
              </span>{' '}
              with AI
            </h1>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
              Bring your imagination to life. Choose a character, record your voice, and create
              amazing talking 3D videos in seconds.
            </p>

            {/* Primary & Secondary CTAs */}
            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
              <button
                type="button"
                onClick={() =>
                  onOpenCharacterCreator
                    ? onOpenCharacterCreator('create')
                    : onStartRecordingForCharacter(selectedCharacter)
                }
                className="t3d-btn-primary inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-6 py-3 text-sm font-bold shadow-md whitespace-nowrap sm:w-auto"
              >
                <Wand2 className="h-4 w-4 shrink-0" />
                Create Your Character
              </button>
              <a
                href="/ai-lip-sync#interactive-demo"
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  if (onOpenDemo) {
                    onOpenDemo();
                  } else {
                    window.location.assign('/ai-lip-sync#interactive-demo');
                  }
                }}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50 whitespace-nowrap sm:w-auto dark:border-slate-700 dark:bg-[#131B31] dark:text-white dark:hover:bg-[#18223D]"
              >
                <Play className="h-4 w-4 shrink-0 fill-current text-[#7C3AED] dark:text-[#A78BFA]" />
                Watch Demo
              </a>
            </div>

            {/* Extra Real Workflow Shortcuts */}
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-semibold text-slate-600 dark:text-slate-400">
              <label className="inline-flex cursor-pointer items-center gap-1.5 hover:text-[#7C3AED] dark:hover:text-[#A78BFA]">
                <Upload className="h-3.5 w-3.5" />
                Upload Audio
                <input
                  type="file"
                  accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.aac"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) onUploadAudioForCharacter(selectedCharacter, file);
                  }}
                  className="hidden"
                />
              </label>
              {onOpenImageTo3d && (
                <button
                  type="button"
                  onClick={onOpenImageTo3d}
                  className="inline-flex items-center gap-1.5 hover:text-[#7C3AED] dark:hover:text-[#A78BFA]"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  Photo → 3D Model
                </button>
              )}
              {onOpenMotionMimic && (
                <button
                  type="button"
                  onClick={onOpenMotionMimic}
                  className="inline-flex items-center gap-1.5 hover:text-[#7C3AED] dark:hover:text-[#A78BFA]"
                >
                  <Film className="h-3.5 w-3.5" />
                  Video → 3D Dance
                </button>
              )}
              {!isSubscribed && onOpenPlans && (
                <button
                  type="button"
                  onClick={onOpenPlans}
                  className="inline-flex items-center gap-1.5 text-amber-700 hover:underline dark:text-amber-400"
                >
                  <Crown className="h-3.5 w-3.5" />
                  Pro ₹299/mo
                </button>
              )}
            </div>
          </div>

          {/* Live Interactive 3D Character Stage */}
          <div className="flex flex-col justify-between lg:col-span-6">
            <div className="relative">
              <Suspense
                fallback={
                  <div
                    className="flex aspect-[4/3] sm:aspect-square w-full flex-col items-center justify-center gap-3 rounded-3xl border border-slate-200/80 p-6 text-center text-white shadow-lg dark:border-slate-800"
                    style={{ background: selectedCharacter.stageBackdrop }}
                  >
                    <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-white/15 text-3xl font-extrabold ring-1 ring-white/25">
                      {selectedCharacter.name.charAt(0).toUpperCase()}
                    </div>
                    <p className="text-sm font-bold">{selectedCharacter.name}</p>
                    <p className="text-xs text-white/80">Preparing 3D stage...</p>
                  </div>
                }
              >
                <TalkingStage3D
                  character={selectedCharacter}
                  reaction={selectedReaction}
                  background={heroBg}
                  aspectRatio="1:1"
                  isPlaying={false}
                  compact
                />
              </Suspense>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="text-sm text-slate-600 dark:text-slate-300">
                  <span className="font-semibold text-slate-900 dark:text-white">{selectedCharacter.name}</span>
                  <span aria-hidden="true" className="mx-2 text-slate-300 dark:text-slate-600">·</span>
                  <span>{selectedCharacter.emotionLabel}</span>
                  <span aria-hidden="true" className="mx-2 text-slate-300 dark:text-slate-600">·</span>
                  <span className="font-semibold text-[#7C3AED] dark:text-[#A78BFA]">
                    {activeReactionInfo.label} ({activeReactionInfo.hindiLabel})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onStartRecordingForCharacter(selectedCharacter)}
                  className="text-xs font-semibold text-[#7C3AED] hover:underline whitespace-nowrap shrink-0 dark:text-[#A78BFA]"
                >
                  Open Studio →
                </button>
              </div>

              {/* Instant Live Reaction Preview Switcher */}
              <div className="mt-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs dark:border-slate-800/80 dark:bg-[#131B31]">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Try 10 Reactions on {selectedCharacter.name}
                  </p>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">Live 3D preview</span>
                </div>
                <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                  {REACTION_PRESETS.map((r) => {
                    const active = selectedReaction === r.id;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => onSelectReaction(r.id)}
                        className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-[#7C3AED] text-white'
                            : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700/70 dark:bg-[#0E1528] dark:text-slate-300 dark:hover:bg-[#18223D]'
                        }`}
                      >
                        {r.label} · {r.hindiLabel}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 3: Four Quick Action Cards (Matches Reference Layout) */}
        <section className="mt-10 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <button
            type="button"
            onClick={() =>
              onOpenCharacterCreator
                ? onOpenCharacterCreator('existing')
                : onStartRecordingForCharacter(selectedCharacter)
            }
            className="group flex flex-col items-start rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:border-[#7C3AED]/60 sm:p-5 dark:border-slate-800/80 dark:bg-[#131B31] dark:hover:border-[#8B5CF6]/70"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/12 text-sky-600 dark:text-sky-400">
              <Sliders className="h-5 w-5" />
            </div>
            <h2 className="mt-3 text-sm font-bold text-slate-900 sm:text-base dark:text-white">
              Customize · कस्टमाइज़
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Dress, pants, glasses, colors &amp; body fit in 3D.
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              onOpenTextToVideo
                ? onOpenTextToVideo(selectedCharacter)
                : onStartRecordingForCharacter(selectedCharacter)
            }
            className="group flex flex-col items-start rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:border-[#7C3AED]/60 sm:p-5 dark:border-slate-800/80 dark:bg-[#131B31] dark:hover:border-[#8B5CF6]/70"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#7C3AED]/12 text-[#7C3AED] dark:text-[#A78BFA]">
              <FileText className="h-5 w-5" />
            </div>
            <h2 className="mt-3 text-sm font-bold text-slate-900 sm:text-base dark:text-white">
              Text to Video
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Turn scripts into animated character videos.
            </p>
          </button>

          <label className="group flex cursor-pointer flex-col items-start rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:border-[#7C3AED]/60 sm:p-5 dark:border-slate-800/80 dark:bg-[#131B31] dark:hover:border-[#8B5CF6]/70">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-fuchsia-500/12 text-fuchsia-600 dark:text-fuchsia-400">
              <Mic className="h-5 w-5" />
            </div>
            <h2 className="mt-3 text-sm font-bold text-slate-900 sm:text-base dark:text-white">
              Audio to Talk
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Upload or record audio for talking videos.
            </p>
            <input
              type="file"
              accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.aac"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) onUploadAudioForCharacter(selectedCharacter, file);
              }}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={() =>
              onOpenDashboard
                ? onOpenDashboard()
                : onStartRecordingForCharacter(selectedCharacter)
            }
            className="group flex flex-col items-start rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:border-[#7C3AED]/60 sm:p-5 dark:border-slate-800/80 dark:bg-[#131B31] dark:hover:border-[#8B5CF6]/70"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400">
              <FolderOpen className="h-5 w-5" />
            </div>
            <h2 className="mt-3 text-sm font-bold text-slate-900 sm:text-base dark:text-white">
              My Creations
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Manage your generated videos.
            </p>
          </button>
        </section>

        {/* SECTION 4A: Featured Characters Horizontal Row (Mobile-friendly + Desktop strip) */}
        {featuredCharacters.length > 0 && (
          <section className="mt-10">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl dark:text-white">
                Featured Characters
              </h2>
              <a
                href="#character-library"
                onClick={(e) => {
                  e.preventDefault();
                  document
                    .getElementById('character-library')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#7C3AED] hover:underline dark:text-[#A78BFA]"
              >
                View All
                <ArrowRight className="h-3.5 w-3.5" />
              </a>
            </div>
            <div className="mt-3.5 flex gap-3 overflow-x-auto pb-2 scrollbar-none">
              {featuredCharacters.slice(0, 10).map((char) => {
                const isSelected = selectedCharacter.id === char.id;
                const snap = char.thumbnailUrl || snapshots[char.id];
                return (
                  <button
                    key={char.id}
                    type="button"
                    onClick={() => onSelectCharacter(char)}
                    className={`flex w-28 sm:w-32 shrink-0 flex-col overflow-hidden rounded-2xl border bg-white text-left transition-all dark:bg-[#131B31] ${
                      isSelected
                        ? 'border-[#7C3AED] ring-2 ring-[#7C3AED]/30'
                        : 'border-slate-200 hover:border-slate-300 dark:border-slate-800/80 dark:hover:border-slate-700'
                    }`}
                  >
                    <div
                      className="flex h-24 w-full items-center justify-center p-1.5 sm:h-28"
                      style={{ background: char.stageBackdrop }}
                    >
                      {snap ? (
                        <img
                          src={snap}
                          alt={`${char.name} preview`}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <span className="text-2xl font-extrabold text-white/90">
                          {char.name.charAt(0).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="p-2">
                      <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                        {char.name}
                      </p>
                      <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                        {char.speciesGroup === 'animal' ? 'Animal' : 'Human'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

      {/* Recently Used Characters Strip (when available) */}
      {recentCharacters.length > 0 && (
        <section className="mt-10 border-t border-slate-200 pt-7 dark:border-slate-800/80">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Recently used</h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">{recentCharacters.length} characters</span>
          </div>
          <div className="mt-3 flex gap-3 overflow-x-auto pb-2 scrollbar-none">
            {recentCharacters.map((char) => (
              <button
                key={char.id}
                type="button"
                onClick={() => onStartRecordingForCharacter(char)}
                className="flex min-h-[56px] shrink-0 items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-left transition-colors hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:hover:bg-[#18223D]"
              >
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg"
                  style={{ background: char.stageBackdrop }}
                >
                  {snapshots[char.id] && (
                    <img
                      src={snapshots[char.id]}
                      alt={`${char.name} 3D avatar`}
                      className="h-full w-full object-contain"
                    />
                  )}
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{char.name}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{char.emotionLabel}</p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Custom Image-to-3D Rigged Models Section */}
      {customCharacters.length > 0 && (
        <section className="mt-10 border-t border-slate-200 pt-7 dark:border-slate-800/80">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Your Photo-to-3D Models · आपके बनाए 3D मॉडल
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Auto-rigged from your uploaded images — ready for Walk, Run, Dance, Lip-Sync &amp; Duet!
              </p>
            </div>
            {onOpenImageTo3d && (
              <button
                type="button"
                onClick={onOpenImageTo3d}
                className="t3d-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold"
              >
                <Wand2 className="h-3.5 w-3.5" />
                Create Another 3D Model
              </button>
            )}
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {customCharacters.map((char) => {
              const isSelected = selectedCharacter.id === char.id;
              const previewImg = snapshots[char.id] || char.customRig?.cutoutImageDataUrl;
              return (
                <article
                  key={char.id}
                  onClick={() => onSelectCharacter(char)}
                  className={`flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-white transition-all dark:bg-[#131B31] ${
                    isSelected
                      ? 'border-[#7C3AED] ring-2 ring-[#7C3AED]/30 shadow-sm'
                      : 'border-slate-200 hover:border-slate-300 dark:border-slate-800/80 dark:hover:border-slate-700'
                  }`}
                >
                  <div
                    className="relative flex h-44 w-full items-center justify-center overflow-hidden p-2"
                    style={{ background: char.stageBackdrop }}
                  >
                    {previewImg && (
                      <img
                        src={previewImg}
                        alt={`${char.name} custom 3D avatar preview`}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-contain"
                      />
                    )}
                    {onDeleteCustomModel && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteCustomModel(char.id);
                        }}
                        aria-label={`Delete ${char.name}`}
                        className="absolute top-2.5 right-2.5 flex h-8 w-8 items-center justify-center rounded-lg bg-slate-950/65 text-white hover:bg-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <span className="absolute top-2.5 left-2.5 rounded-md bg-slate-950/70 px-2 py-0.5 text-[10px] font-bold text-white">
                      {char.emotionLabel}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col p-3.5">
                    <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">{char.name}</h3>
                    <p className="mt-1 line-clamp-2 flex-1 text-xs text-slate-500 dark:text-slate-400">{char.tagline}</p>
                    <div className="mt-3 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectCharacter(char);
                        }}
                        className={`min-h-[40px] flex-1 rounded-xl px-2.5 text-xs font-semibold ${
                          isSelected
                            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                            : 'border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-100 dark:hover:bg-[#18223D]'
                        }`}
                      >
                        {isSelected ? 'Model 1' : 'Select'}
                      </button>
                      {!isSelected && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onStartDuetWithPartner(char);
                          }}
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[#7C3AED]/40 bg-[#7C3AED]/10 px-2.5 text-xs font-bold text-[#7C3AED] hover:bg-[#7C3AED] hover:text-white dark:border-[#8B5CF6]/40 dark:bg-[#8B5CF6]/15 dark:text-[#C4B5FD] dark:hover:bg-[#7C3AED] dark:hover:text-white"
                        >
                          <Users className="h-3.5 w-3.5" />
                          + Duet
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onStartRecordingForCharacter(char);
                        }}
                        aria-label={`Record with ${char.name}`}
                        className="t3d-btn-primary flex h-[40px] w-[40px] items-center justify-center rounded-xl"
                      >
                        <Mic className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Character Selection Library */}
      <section id="character-library" className="mt-12 border-t border-slate-200 pt-8 dark:border-slate-800/80">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              3D Character Library
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {featuredCharacters.length} featured · {libraryCharacters.length} built-in 3D cartoon
              characters
            </p>
          </div>

          <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center md:w-auto">
            {/* Search Input */}
            <div className="relative w-full md:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search मुर्गा, बकरी, तोता, बिल्ली, गाय, cat, dog..."
                aria-label="Search characters"
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#7C3AED] focus:outline-none dark:border-slate-700/80 dark:bg-[#131B31] dark:text-white dark:placeholder:text-slate-500"
              />
            </div>
          </div>
        </div>

        {/* Category Filter Tabs (Interactive Segmented Buttons) */}
        <div className="mt-5 flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          {EMOTION_CATEGORIES.map((cat) => {
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`min-h-[40px] rounded-xl px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#7C3AED] text-white shadow-sm'
                    : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:bg-[#131B31] dark:text-slate-300 dark:hover:bg-[#18223D] dark:hover:text-white'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Character Cards Grid */}
        {filteredCharacters.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800/80 dark:bg-[#131B31]">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">No characters match "{searchQuery}"</p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setActiveCategory('all');
              }}
              className="mt-3 text-sm font-semibold text-[#7C3AED] hover:underline dark:text-[#A78BFA]"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredCharacters.map((char) => {
              const isSelected = selectedCharacter.id === char.id;
              const isFav = favoriteIds.includes(char.id);
              const snap = char.thumbnailUrl || snapshots[char.id];

              return (
                <article
                  key={char.id}
                  onClick={() => onSelectCharacter(char)}
                  className={`group flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-white transition-all dark:bg-[#131B31] ${
                    isSelected
                      ? 'border-[#7C3AED] ring-2 ring-[#7C3AED]/30 shadow-md'
                      : 'border-slate-200 hover:border-slate-300 dark:border-slate-800/80 dark:hover:border-slate-700'
                  }`}
                >
                  {/* 3D Character Portrait Stage */}
                  <div
                    className="relative flex h-52 w-full items-center justify-center overflow-hidden p-2"
                    style={{ background: char.stageBackdrop }}
                  >
                    {snap ? (
                      <img
                        src={snap}
                        alt={`${char.name} 3D character preview`}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-contain transition-transform duration-200 group-hover:scale-105"
                      />
                    ) : char.source === 'github' && glbThumbFailed[char.id] ? (
                      <div className="flex flex-col items-center justify-center gap-1.5 text-center text-white">
                        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/15 text-2xl font-extrabold ring-1 ring-white/25">
                          {char.name.charAt(0).toUpperCase()}
                        </div>
                        <span className="rounded-md bg-slate-950/50 px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase">
                          3D GLB · Ready
                        </span>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center gap-2 text-center text-white/90">
                        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/15 text-2xl font-extrabold ring-1 ring-white/20">
                          {char.name.charAt(0).toUpperCase()}
                        </div>
                        <span className="text-[11px] font-medium text-white/80">
                          {char.glbUrl ? '3D Preview' : char.emotionLabel}
                        </span>
                      </div>
                    )}

                    {/* Favorite Button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavorite(char.id);
                      }}
                      aria-label={isFav ? `Remove ${char.name} from favorites` : `Favorite ${char.name}`}
                      className="absolute top-2.5 right-2.5 flex h-10 w-10 items-center justify-center rounded-lg bg-slate-950/60 text-white transition-colors hover:bg-slate-950/80"
                    >
                      <Heart
                        className={`h-4 w-4 ${isFav ? 'fill-rose-500 text-rose-500' : 'text-white'}`}
                      />
                    </button>

                    {isSelected && (
                      <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1 rounded-md bg-[#7C3AED] px-2 py-0.5 text-xs font-semibold text-white">
                        <Check className="h-3.5 w-3.5" />
                        Selected
                      </div>
                    )}
                  </div>

                  {/* Clean Metadata + Actions */}
                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">{char.name}</h3>
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        {char.emotionLabel}
                        {char.featured ? ' · Featured' : ''}
                      </span>
                    </div>
                    <p className="mt-1.5 flex-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {char.tagline}
                    </p>

                    <div className="mt-4 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectCharacter(char);
                        }}
                        className={`min-h-[44px] min-w-0 flex-1 truncate rounded-xl px-2.5 text-xs font-semibold transition-colors ${
                          isSelected
                            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                            : 'border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-100 dark:hover:bg-[#18223D]'
                        }`}
                      >
                        {isSelected ? 'Model 1' : 'Select'}
                      </button>
                      {!isSelected && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onStartDuetWithPartner(char);
                          }}
                          title={`Pair ${char.name} as 2nd model with ${selectedCharacter.name}`}
                          className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border border-[#7C3AED]/40 bg-[#7C3AED]/10 px-2.5 text-xs font-bold text-[#7C3AED] transition-colors hover:bg-[#7C3AED] hover:text-white whitespace-nowrap dark:border-[#8B5CF6]/40 dark:bg-[#8B5CF6]/15 dark:text-[#C4B5FD] dark:hover:bg-[#7C3AED] dark:hover:text-white"
                        >
                          <Users className="h-3.5 w-3.5" />
                          + Duet
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onStartRecordingForCharacter(char);
                        }}
                        aria-label={`Record voice with ${char.name}`}
                        title={`Record voice with ${char.name}`}
                        className="t3d-btn-primary flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl"
                      >
                        <Mic className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Separate External GLB / GitHub Models Section (Collapsed by Default) */}
      {(remoteModelsConfigured || remoteModels.length > 0) && (
        <section
          id="external-glb-library"
          className="mt-10 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 dark:border-slate-800/80 dark:bg-[#0E1528]/70"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <Package className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  External GLB Library · बाहरी मॉडल ({remoteModels.length})
                </h2>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                  Optional GitHub-imported 3D models kept separate from the main TALK3D cartoon lineup.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onRefreshRemoteModels && (
                <button
                  type="button"
                  onClick={onRefreshRemoteModels}
                  disabled={syncingRemoteModels}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap dark:border-slate-700/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingRemoteModels ? 'animate-spin' : ''}`} />
                  {syncingRemoteModels ? 'Syncing...' : 'Sync Models'}
                </button>
              )}
              <button
                type="button"
                aria-expanded={showExternalModels}
                onClick={() => setShowExternalModels((prev) => !prev)}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
              >
                {showExternalModels ? 'Hide Models' : `Browse Models (${remoteModels.length})`}
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-200 ${
                    showExternalModels ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </div>
          </div>

          {showExternalModels && (
            <div className="mt-4 border-t border-slate-200/80 pt-4 dark:border-slate-800/80">
              {remoteModels.length > 6 && (
                <div className="relative mb-4 w-full sm:w-72">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={externalSearchQuery}
                    onChange={(e) => setExternalSearchQuery(e.target.value)}
                    placeholder="Search external GLB models..."
                    aria-label="Search external GLB models"
                    className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white pr-4 pl-10 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#7C3AED] focus:outline-none dark:border-slate-700/80 dark:bg-[#131B31] dark:text-white dark:placeholder:text-slate-500"
                  />
                </div>
              )}

              {filteredExternalModels.length === 0 ? (
                <p className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-[#131B31] dark:text-slate-400">
                  {remoteModels.length === 0
                    ? 'No external GitHub GLB models synced yet.'
                    : `No external models match "${externalSearchQuery}".`}
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {filteredExternalModels.map((char) => {
                    const isSelected = selectedCharacter.id === char.id;
                    const isFav = favoriteIds.includes(char.id);
                    const snap = char.thumbnailUrl || snapshots[char.id];

                    return (
                      <article
                        key={char.id}
                        onClick={() => onSelectCharacter(char)}
                        className={`group flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-white transition-all dark:bg-[#131B31] ${
                          isSelected
                            ? 'border-[#7C3AED] ring-2 ring-[#7C3AED]/30 shadow-md'
                            : 'border-slate-200 hover:border-slate-300 dark:border-slate-800/80 dark:hover:border-slate-700'
                        }`}
                      >
                        <div
                          className="relative flex h-44 w-full items-center justify-center overflow-hidden p-2"
                          style={{ background: char.stageBackdrop }}
                        >
                          {snap ? (
                            <img
                              src={snap}
                              alt={`${char.name} external 3D model preview`}
                              loading="lazy"
                              decoding="async"
                              className="h-full w-full object-contain transition-transform duration-200 group-hover:scale-105"
                            />
                          ) : char.source === 'github' && glbThumbFailed[char.id] ? (
                            <div className="flex flex-col items-center justify-center gap-1.5 text-center text-white">
                              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15 text-xl font-extrabold ring-1 ring-white/25">
                                {char.name.charAt(0).toUpperCase()}
                              </div>
                              <span className="rounded-md bg-slate-950/50 px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase">
                                3D GLB · Ready
                              </span>
                            </div>
                          ) : (
                            <div className="flex flex-col items-center justify-center gap-2 text-center text-white/90">
                              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15 text-xl font-extrabold ring-1 ring-white/20">
                                {char.name.charAt(0).toUpperCase()}
                              </div>
                              <span className="text-[11px] font-medium text-white/80">
                                3D Preview
                              </span>
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleFavorite(char.id);
                            }}
                            aria-label={isFav ? `Remove ${char.name} from favorites` : `Favorite ${char.name}`}
                            className="absolute top-2.5 right-2.5 flex h-9 w-9 items-center justify-center rounded-lg bg-slate-950/60 text-white transition-colors hover:bg-slate-950/80"
                          >
                            <Heart
                              className={`h-4 w-4 ${isFav ? 'fill-rose-500 text-rose-500' : 'text-white'}`}
                            />
                          </button>

                          {isSelected && (
                            <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1 rounded-md bg-[#7C3AED] px-2 py-0.5 text-xs font-semibold text-white">
                              <Check className="h-3.5 w-3.5" />
                              Selected
                            </div>
                          )}
                        </div>

                        <div className="flex flex-1 flex-col p-3.5">
                          <div className="flex items-baseline justify-between gap-2">
                            <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                              {char.name}
                            </h3>
                            <span className="shrink-0 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              GLB
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 flex-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                            {char.tagline}
                          </p>
                          <div className="mt-3 flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectCharacter(char);
                              }}
                              className={`min-h-[40px] min-w-0 flex-1 truncate rounded-xl px-2.5 text-xs font-semibold transition-colors ${
                                isSelected
                                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                                  : 'border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-100 dark:hover:bg-[#18223D]'
                              }`}
                            >
                              {isSelected ? 'Model 1' : 'Select'}
                            </button>
                            {!isSelected && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onStartDuetWithPartner(char);
                                }}
                                title={`Pair ${char.name} as 2nd model with ${selectedCharacter.name}`}
                                className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl border border-[#7C3AED]/40 bg-[#7C3AED]/10 px-2.5 text-xs font-bold text-[#7C3AED] transition-colors hover:bg-[#7C3AED] hover:text-white whitespace-nowrap dark:border-[#8B5CF6]/40 dark:bg-[#8B5CF6]/15 dark:text-[#C4B5FD] dark:hover:bg-[#7C3AED] dark:hover:text-white"
                              >
                                <Users className="h-3.5 w-3.5" />
                                + Duet
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onStartRecordingForCharacter(char);
                              }}
                              aria-label={`Record voice with ${char.name}`}
                              title={`Record voice with ${char.name}`}
                              className="t3d-btn-primary flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-xl"
                            >
                              <Mic className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* SECTION 5: How TALK3D Works */}
      <section className="mt-16 border-t border-slate-200 pt-12 dark:border-slate-800/80">
        <div className="max-w-xl">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            How TALK3D Works
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Create expressive 3D talking videos in three simple steps directly in your browser.
          </p>
        </div>
        <ol className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3">
          {[
            {
              step: '01',
              title: 'Choose Your Character',
              desc: 'Pick from ready-made human and animal 3D avatars or build an original character in the Creator.',
            },
            {
              step: '02',
              title: 'Record or Upload Your Voice',
              desc: 'Speak into your mic, upload audio, or type a script with AI Text-to-Speech and instant lip-sync.',
            },
            {
              step: '03',
              title: 'Generate and Share Your Video',
              desc: 'Preview facial expressions, hand gestures, and scenes, then export and share HD videos.',
            },
          ].map((item) => (
            <li
              key={item.step}
              className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800/80 dark:bg-[#131B31]"
            >
              <span className="font-mono-tabular text-xs font-bold text-[#7C3AED] dark:text-[#A78BFA]">
                STEP {item.step}
              </span>
              <h3 className="mt-2 text-base font-bold text-slate-900 dark:text-white">
                {item.title}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {item.desc}
              </p>
            </li>
          ))}
        </ol>
      </section>

      {/* SECTION 6: Supported Feature Highlights */}
      <section className="mt-14 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        {[
          '3D Human & Animal Characters',
          'Real-Time AI Lip-Sync',
          'Text-to-Video TTS',
          'Audio-to-Video Sync',
          'Facial Expressions',
          '5-Finger Hand Gestures',
          'Character Customization',
          'HD Video Export & Sharing',
        ].map((feature) => (
          <div
            key={feature}
            className="rounded-xl border border-slate-200/90 bg-white px-4 py-3.5 text-xs font-semibold text-slate-800 sm:text-sm dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200"
          >
            {feature}
          </div>
        ))}
      </section>

      {/* SECTION 7: Final CTA Banner */}
      <section className="mt-16 overflow-hidden rounded-3xl border border-slate-200 bg-gradient-to-br from-[#7C3AED]/10 via-white to-[#2563EB]/10 p-8 text-center sm:p-12 dark:border-slate-800 dark:from-[#7C3AED]/20 dark:via-[#131B31] dark:to-[#2563EB]/20">
        <h2
          className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-white"
          style={{ textWrap: 'balance' }}
        >
          Your Character. Your Voice. Your Story.
        </h2>
        <p className="mx-auto mt-3 max-w-lg text-sm text-slate-600 sm:text-base dark:text-slate-300">
          Start creating amazing talking 3D videos with TALK3D.
        </p>
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={() => onStartRecordingForCharacter(selectedCharacter)}
            className="t3d-btn-primary inline-flex min-h-[48px] items-center gap-2 rounded-xl px-7 py-3 text-sm font-bold shadow-md"
          >
            Start Creating Now
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </section>
      </div>
    </div>
  );
};
