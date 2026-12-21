import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Heart, Mic, Search, Check, Upload, Users, Wand2, Trash2, Crown, Film, RefreshCw } from 'lucide-react';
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
  onDeleteCustomModel?: (modelId: string) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  selectedCharacter,
  selectedReaction,
  favoriteIds,
  recentIds,
  customModels = [],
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
  onDeleteCustomModel,
}) => {
  const [activeCategory, setActiveCategory] = useState<CharacterFilterId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [snapshots, setSnapshots] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const c of [...remoteModels, ...CHARACTERS]) {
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
  // 2. Prioritizes persisted localStorage hits (0ms, 0 KB) and renders fresh GLB thumbnails
  //    (GitHub auto-synced models + chicken-brown.glb) FIRST before procedural portraits.
  // 3. Yields between renders with setTimeout so scrolling & taps stay responsive on mobile.
  useEffect(() => {
    const runId = ++activeRunRef.current;
    const allChars = [...customCharacters, ...remoteModels, ...CHARACTERS];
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
  }, [customCharacters, remoteModels]);

  const libraryCharacters = useMemo(
    () => [...remoteModels, ...CHARACTERS],
    [remoteModels]
  );

  const filteredCharacters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return libraryCharacters.filter((c) => {
      const species = c.speciesGroup ?? 'human';
      const matchesCat =
        activeCategory === 'all' ||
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
    <div className="mx-auto w-full max-w-7xl overflow-x-clip px-3 pt-4 pb-24 sm:px-6 sm:pt-6 lg:px-8 lg:pb-14">
      {/* Hero Stage Split: Clear Instructions + Live Interactive 3D Character */}
      <section className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
        <div className="flex flex-col justify-center lg:col-span-6">
          <p className="text-sm font-semibold text-[#FF4D3D]">{APP_CONFIG.APP_TAGLINE}</p>
          <h1
            className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl"
            style={{ textWrap: 'balance' }}
          >
            Turn your voice into a 3D talking reaction video in seconds.
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600">
            Pick an expressive 3D character, dress them in 10 layered 3D outfits, set real 3D scenes
            (Chabutra, Farm, Charpai, Bed, Home &amp; more) with hand-held tools, sync AI Voice or
            recorded audio, and export HD Reels videos.
          </p>

          {/* Primary Action */}
          <div className="mt-6 grid grid-cols-1 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
            <button
              type="button"
              onClick={() => onStartRecordingForCharacter(selectedCharacter)}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl bg-[#FF4D3D] px-5 py-3 text-sm font-bold text-white shadow-sm transition-transform hover:bg-[#EA3E2E] active:scale-[0.98] whitespace-nowrap sm:w-auto sm:px-6"
            >
              <Mic className="h-4 w-4 shrink-0" />
              <span className="truncate">Open Studio with {selectedCharacter.name}</span>
            </button>
            <label className="inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-900 bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap sm:w-auto">
              <Upload className="h-4 w-4 shrink-0" />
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
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[#FF4D3D]/40 bg-[#FF4D3D]/10 px-5 py-3 text-sm font-bold text-[#FF4D3D] transition-colors hover:bg-[#FF4D3D] hover:text-white whitespace-nowrap sm:w-auto"
              >
                <Wand2 className="h-4 w-4 shrink-0" />
                Photo → 3D Model
              </button>
            )}
            {onOpenMotionMimic && (
              <button
                type="button"
                onClick={onOpenMotionMimic}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-900 shadow-xs transition-colors hover:border-[#FF4D3D] hover:bg-[#FF4D3D]/5 hover:text-[#FF4D3D] whitespace-nowrap sm:w-auto"
              >
                <Film className="h-4 w-4 shrink-0 text-[#FF4D3D]" />
                Video → 3D Dance
              </button>
            )}
            {!isSubscribed && onOpenPlans && (
              <button
                type="button"
                onClick={onOpenPlans}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-5 py-3 text-sm font-bold text-amber-900 transition-colors hover:bg-amber-100 whitespace-nowrap sm:w-auto"
              >
                <Crown className="h-4 w-4 shrink-0 text-amber-600" />
                Unlock Pro ₹299/mo
              </button>
            )}
          </div>

          {/* Clear 3-Step Creator Subscription Workflow */}
          <ol className="mt-8 grid grid-cols-1 gap-4 border-t border-slate-200 pt-6 sm:grid-cols-3">
            <li>
              <p className="font-mono-tabular text-xs font-semibold text-slate-400">01</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">Character + Real 3D Outfit</p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                6 Style Stars, 12 Animals &amp; 14 Humans + 10 real 3D outfits (Kurta, Saree, Police &amp; more).
              </p>
            </li>
            <li>
              <p className="font-mono-tabular text-xs font-semibold text-slate-400">02</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">3D Scene, Tools &amp; Voice</p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                Chabutra, Farm, Charpai &amp; Palang 3D sets, 12 hand-held tools, AI TTS &amp; lip-sync.
              </p>
            </li>
            <li>
              <p className="font-mono-tabular text-xs font-semibold text-slate-400">03</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">Subscribe &amp; Export HD</p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                Live preview is open anytime; Creator Subscription unlocks HD MP4 export &amp; all Pro tools.
              </p>
            </li>
          </ol>
        </div>

        {/* Live Interactive 3D Preview Anchor */}
        <div className="flex flex-col justify-between lg:col-span-6">
          <div className="relative">
            <Suspense
              fallback={
                <div
                  className="flex aspect-square w-full flex-col items-center justify-center gap-3 rounded-3xl border border-slate-200/80 p-6 text-center text-white shadow-sm"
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
              <div className="text-sm text-slate-600">
                <span className="font-semibold text-slate-900">{selectedCharacter.name}</span>
                <span aria-hidden="true" className="mx-2 text-slate-300">
                  ·
                </span>
                <span>{selectedCharacter.emotionLabel}</span>
                <span aria-hidden="true" className="mx-2 text-slate-300">
                  ·
                </span>
                <span className="font-semibold text-[#FF4D3D]">
                  {activeReactionInfo.label} ({activeReactionInfo.hindiLabel})
                </span>
              </div>
              <button
                type="button"
                onClick={() => onStartRecordingForCharacter(selectedCharacter)}
                className="text-xs font-semibold text-[#FF4D3D] hover:underline whitespace-nowrap shrink-0"
              >
                Open Voice Studio →
              </button>
            </div>

            {/* Live 10-Reaction Preview Switcher for Selected 3D Character */}
            <div className="mt-3 rounded-2xl border border-slate-200 bg-white p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-900">
                  Try 10 Reactions on {selectedCharacter.name}
                </p>
                <span className="text-[11px] text-slate-500">Instant 3D live preview</span>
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
                          ? 'bg-[#FF4D3D] text-white'
                          : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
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

      {/* Recently Used Characters Strip (when available) */}
      {recentCharacters.length > 0 && (
        <section className="mt-10 border-t border-slate-200 pt-7">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-bold text-slate-900">Recently used</h2>
            <span className="text-xs text-slate-500">{recentCharacters.length} characters</span>
          </div>
          <div className="mt-3 flex gap-3 overflow-x-auto pb-2 scrollbar-none">
            {recentCharacters.map((char) => (
              <button
                key={char.id}
                type="button"
                onClick={() => onStartRecordingForCharacter(char)}
                className="flex min-h-[56px] shrink-0 items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-left transition-colors hover:border-slate-300 hover:bg-slate-50"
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
                  <p className="text-sm font-semibold text-slate-900">{char.name}</p>
                  <p className="text-xs text-slate-500">{char.emotionLabel}</p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Custom Image-to-3D Rigged Models Section */}
      {customCharacters.length > 0 && (
        <section className="mt-10 border-t border-slate-200 pt-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Your Photo-to-3D Models · आपके बनाए 3D मॉडल
              </h2>
              <p className="text-xs text-slate-500">
                Auto-rigged from your uploaded images — ready for Walk, Run, Dance, Lip-Sync &amp; Duet!
              </p>
            </div>
            {onOpenImageTo3d && (
              <button
                type="button"
                onClick={onOpenImageTo3d}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
              >
                <Wand2 className="h-3.5 w-3.5 text-[#FF4D3D]" />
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
                  className={`flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-white transition-all ${
                    isSelected
                      ? 'border-[#FF4D3D] ring-2 ring-[#FF4D3D]/25 shadow-sm'
                      : 'border-slate-200 hover:border-slate-300'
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
                    <h3 className="truncate text-sm font-bold text-slate-900">{char.name}</h3>
                    <p className="mt-1 line-clamp-2 flex-1 text-xs text-slate-500">{char.tagline}</p>
                    <div className="mt-3 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectCharacter(char);
                        }}
                        className={`min-h-[40px] flex-1 rounded-xl px-2.5 text-xs font-semibold ${
                          isSelected
                            ? 'bg-slate-900 text-white'
                            : 'border border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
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
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[#FF4D3D]/40 bg-[#FF4D3D]/10 px-2.5 text-xs font-bold text-[#FF4D3D] hover:bg-[#FF4D3D] hover:text-white"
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
                        className="flex h-[40px] w-[40px] items-center justify-center rounded-xl bg-[#FF4D3D] text-white hover:bg-[#EA3E2E]"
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
      <section id="character-library" className="mt-12 border-t border-slate-200 pt-8">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              3D Character Library
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {featuredCharacters.length} featured · {libraryCharacters.length} ready-made animated 3D
              characters{remoteModels.length > 0 ? ` (includes ${remoteModels.length} auto-synced GitHub GLB)` : ''}
            </p>
          </div>

          <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center md:w-auto">
            {(remoteModelsConfigured || remoteModels.length > 0) && onRefreshRemoteModels && (
              <button
                type="button"
                onClick={onRefreshRemoteModels}
                disabled={syncingRemoteModels}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncingRemoteModels ? 'animate-spin' : ''}`} />
                {syncingRemoteModels ? 'Syncing...' : 'Sync Models'}
              </button>
            )}
            {/* Search Input */}
            <div className="relative w-full md:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search मुर्गा, बकरी, तोता, बिल्ली, गाय, cat, dog..."
                aria-label="Search characters"
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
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
                className={`min-h-[40px] rounded-lg px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Character Cards Grid */}
        {filteredCharacters.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-10 text-center">
            <p className="text-sm font-semibold text-slate-900">No characters match "{searchQuery}"</p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setActiveCategory('all');
              }}
              className="mt-3 text-sm font-semibold text-[#FF4D3D] hover:underline"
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
                  className={`group flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-white transition-all ${
                    isSelected
                      ? 'border-[#FF4D3D] ring-2 ring-[#FF4D3D]/25 shadow-sm'
                      : 'border-slate-200 hover:border-slate-300'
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
                        className={`h-4 w-4 ${isFav ? 'fill-[#FF4D3D] text-[#FF4D3D]' : 'text-white'}`}
                      />
                    </button>

                    {isSelected && (
                      <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1 rounded-md bg-[#FF4D3D] px-2 py-0.5 text-xs font-semibold text-white">
                        <Check className="h-3.5 w-3.5" />
                        Selected
                      </div>
                    )}
                  </div>

                  {/* Clean Metadata + Actions */}
                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-base font-bold text-slate-900">{char.name}</h3>
                      <span className="text-xs font-medium text-slate-500">
                        {char.emotionLabel}
                        {char.featured ? ' · Featured' : ''}
                      </span>
                    </div>
                    <p className="mt-1.5 flex-1 text-xs leading-relaxed text-slate-600">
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
                            ? 'bg-slate-900 text-white'
                            : 'border border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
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
                          className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border border-[#FF4D3D]/40 bg-[#FF4D3D]/10 px-2.5 text-xs font-bold text-[#FF4D3D] transition-colors hover:bg-[#FF4D3D] hover:text-white whitespace-nowrap"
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
                        className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl bg-[#FF4D3D] text-white transition-colors hover:bg-[#EA3E2E]"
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
    </div>
  );
};
