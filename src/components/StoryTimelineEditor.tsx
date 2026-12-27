import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Car,
  Diamond,
  MessageSquare,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  User,
  Wand2,
} from 'lucide-react';
import type {
  ActionType,
  CameraShotType,
  ReactionType,
  StoryKeyframe,
  StoryKeyframeEasing,
  StoryKeyframeTargetType,
  StoryScene,
} from '../types/talk3d';
import { ACTION_PRESETS, CAMERA_SHOT_PRESETS, REACTION_PRESETS } from '../config/appConfig';
import { getStageObjectPreset } from '../config/storyPresets';
import {
  MAX_STORY_SCENE_DURATION_SEC,
  MIN_STORY_SCENE_DURATION_SEC,
  clampSceneDurationSec,
  getSceneActorsList,
  getStorySceneDurationSec,
  getTargetKeyframes,
  snapTimeSec,
  type StoryMotionPresetId,
} from '../engine/storyKeyframeEngine';

const DURATION_PRESETS = [4, 6, 8, 10, 12, 15, 20, 30, 45, 60, 90, 120, 180, 300];

export interface StoryTimelineEditorProps {
  scene: StoryScene;
  getCharacterName: (charId: string) => string;
  scrubTimeSec: number;
  isPlaying: boolean;
  selectedTarget: { type: StoryKeyframeTargetType; id: string };
  onSelectTarget: (target: { type: StoryKeyframeTargetType; id: string }) => void;
  onScrubTime: (timeSec: number) => void;
  onTogglePlay: () => void;
  onRestart: () => void;
  onAddKeyframeAtPlayhead: () => void;
  onUpdateKeyframe: (id: string, patch: Partial<StoryKeyframe>) => void;
  onDeleteKeyframe: (id: string) => void;
  onClearTargetKeyframes: () => void;
  onApplyMotionPreset: (preset: StoryMotionPresetId) => void;
  onChangeSceneDuration: (durationSec: number) => void;
}

const ACTOR_COLORS = [
  'bg-rose-500 border-rose-600 text-white',
  'bg-sky-500 border-sky-600 text-white',
  'bg-emerald-500 border-emerald-600 text-white',
  'bg-amber-500 border-amber-600 text-white',
  'bg-fuchsia-500 border-fuchsia-600 text-white',
  'bg-indigo-500 border-indigo-600 text-white',
];

const ACTOR_ROW_TINTS = [
  'bg-rose-500/10',
  'bg-sky-500/10',
  'bg-emerald-500/10',
  'bg-amber-500/10',
  'bg-fuchsia-500/10',
  'bg-indigo-500/10',
];

export const StoryTimelineEditor: React.FC<StoryTimelineEditorProps> = ({
  scene,
  getCharacterName,
  scrubTimeSec,
  isPlaying,
  selectedTarget,
  onSelectTarget,
  onScrubTime,
  onTogglePlay,
  onRestart,
  onAddKeyframeAtPlayhead,
  onUpdateKeyframe,
  onDeleteKeyframe,
  onClearTargetKeyframes,
  onApplyMotionPreset,
  onChangeSceneDuration,
}) => {
  const [selectedKfId, setSelectedKfId] = useState<string | null>(null);
  const rulerRef = useRef<HTMLDivElement | null>(null);

  const durationSec = useMemo(() => getStorySceneDurationSec(scene), [scene]);
  const actors = useMemo(() => getSceneActorsList(scene), [scene]);
  const totalKfs = scene.keyframes?.length ?? 0;

  const selectedTargetLabel = useMemo(() => {
    if (selectedTarget.type === 'camera') return 'Camera';
    if (selectedTarget.type === 'object') {
      const obj = scene.objects.find((o) => o.id === selectedTarget.id);
      return obj ? getStageObjectPreset(obj.type).label : 'Object';
    }
    const actor = actors.find((a) => a.id === selectedTarget.id);
    return actor ? getCharacterName(actor.characterId) : 'Character';
  }, [selectedTarget, scene.objects, actors, getCharacterName]);

  const selectedKf = useMemo(
    () => (scene.keyframes ?? []).find((k) => k.id === selectedKfId) ?? null,
    [scene.keyframes, selectedKfId]
  );

  const selectedTargetKfCount = useMemo(
    () => getTargetKeyframes(scene.keyframes, selectedTarget.type, selectedTarget.id).length,
    [scene.keyframes, selectedTarget]
  );

  const dialogueSpans = useMemo(() => {
    let cursor = 0;
    return scene.dialogues.map((d, idx) => {
      const dur = Math.max(0.8, d.durationSec ?? 2.4);
      const start = cursor;
      const end = start + dur;
      cursor = end + 0.25;
      return { id: d.id, label: d.text.trim() || `Line ${idx + 1}`, start, end };
    });
  }, [scene.dialogues]);

  const playheadPct = Math.min(100, Math.max(0, (scrubTimeSec / Math.max(0.1, durationSec)) * 100));

  const scrubFromPointer = (clientX: number) => {
    const el = rulerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
    onScrubTime(snapTimeSec(ratio * durationSec));
  };

  const tickStep =
    durationSec <= 10
      ? 1
      : durationSec <= 24
        ? 2
        : durationSec <= 60
          ? 5
          : durationSec <= 150
            ? 10
            : 20;
  const ticks: number[] = [];
  for (let t = 0; t <= Math.ceil(durationSec); t += tickStep) {
    if (t <= durationSec + 0.01) ticks.push(t);
  }

  const updateDuration = (next: number) => {
    const clamped = clampSceneDurationSec(next);
    onChangeSceneDuration(clamped);
    if (scrubTimeSec > clamped) {
      onScrubTime(clamped);
    }
  };

  // Scale scrollable track width gently for longer timelines so diamonds stay easy to tap on mobile
  const trackMinWidthPx = durationSec > 18 ? Math.min(2600, Math.round(durationSec * 28)) : 0;

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0F1629]">
      {/* Transport & Big Friendly Keyframe Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/90 px-3 py-2.5 dark:border-slate-800 dark:bg-[#131B31]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onRestart}
            title="Start from 0s"
            aria-label="Restart scene timeline"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-200"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-bold text-white hover:bg-slate-800 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>
          <span className="ml-1 rounded-lg bg-slate-200/80 px-2 py-1 font-mono text-[11px] font-bold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
            {scrubTimeSec.toFixed(1)}s / {durationSec.toFixed(1)}s
          </span>
        </div>

        <button
          type="button"
          onClick={onAddKeyframeAtPlayhead}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#FF4D3D] px-3 text-xs font-bold text-white shadow-sm transition hover:bg-[#e53f30]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>+ Keyframe: {selectedTargetLabel} @ {scrubTimeSec.toFixed(1)}s</span>
        </button>
      </div>

      {/* Timeline Length / Extend Bar (ALWAYS visible on mobile & desktop!) */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200/80 bg-sky-50/60 px-3 py-2 text-[11px] dark:border-slate-800/80 dark:bg-[#101A33]">
        <span className="font-bold text-slate-700 dark:text-slate-200">
          Timeline Length · समय:
        </span>
        <button
          type="button"
          aria-label="Shrink timeline by 5 seconds"
          disabled={durationSec <= MIN_STORY_SCENE_DURATION_SEC + 0.1}
          onClick={() => updateDuration(durationSec - 5)}
          className="inline-flex h-7 items-center gap-0.5 rounded-lg border border-slate-300 bg-white px-2 text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-200"
        >
          <Minus className="h-3 w-3" />
          5s
        </button>
        <select
          aria-label="Scene duration preset"
          value={DURATION_PRESETS.includes(Math.round(durationSec)) ? Math.round(durationSec) : 'custom'}
          onChange={(e) => {
            if (e.target.value !== 'custom') updateDuration(Number(e.target.value));
          }}
          className="h-7 rounded-lg border border-slate-300 bg-white px-1.5 text-[11px] font-bold text-slate-800 dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-100"
        >
          {!DURATION_PRESETS.includes(Math.round(durationSec)) && (
            <option value="custom">{Math.round(durationSec)}s</option>
          )}
          {DURATION_PRESETS.map((sec) => (
            <option key={sec} value={sec}>
              {sec >= 60 ? `${sec / 60}m (${sec}s)` : `${sec}s`}
            </option>
          ))}
        </select>
        <input
          type="number"
          aria-label="Custom timeline seconds"
          min={Math.ceil(MIN_STORY_SCENE_DURATION_SEC)}
          max={MAX_STORY_SCENE_DURATION_SEC}
          value={Math.round(durationSec)}
          onChange={(e) => {
            const val = Number(e.target.value);
            if (Number.isFinite(val) && val >= MIN_STORY_SCENE_DURATION_SEC) {
              updateDuration(val);
            }
          }}
          className="h-7 w-14 rounded-lg border border-slate-300 bg-white px-1.5 text-center font-mono text-[11px] font-bold text-slate-800 dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-100"
        />
        <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">sec</span>
        <button
          type="button"
          aria-label="Extend timeline by 5 seconds"
          disabled={durationSec >= MAX_STORY_SCENE_DURATION_SEC}
          onClick={() => updateDuration(durationSec + 5)}
          className="inline-flex h-7 items-center gap-0.5 rounded-lg bg-emerald-600 px-2.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-40"
        >
          <Plus className="h-3 w-3" />
          5s
        </button>
        <button
          type="button"
          aria-label="Extend timeline by 10 seconds"
          disabled={durationSec >= MAX_STORY_SCENE_DURATION_SEC}
          onClick={() => updateDuration(durationSec + 10)}
          className="inline-flex h-7 items-center gap-0.5 rounded-lg bg-sky-600 px-2.5 text-[11px] font-bold text-white hover:bg-sky-700 disabled:opacity-40"
        >
          <Plus className="h-3 w-3" />
          10s
        </button>
        <button
          type="button"
          aria-label="Extend timeline by 30 seconds"
          disabled={durationSec >= MAX_STORY_SCENE_DURATION_SEC}
          onClick={() => updateDuration(durationSec + 30)}
          className="inline-flex h-7 items-center gap-0.5 rounded-lg bg-violet-600 px-2.5 text-[11px] font-bold text-white hover:bg-violet-700 disabled:opacity-40"
        >
          <Plus className="h-3 w-3" />
          30s
        </button>
      </div>

      {/* 1-Tap Easy Animation Presets (Beginner Friendly!) */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200/80 bg-white px-3 py-2 dark:border-slate-800/80 dark:bg-[#0F1629]">
        <span className="mr-1 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-violet-700 dark:text-violet-300">
          <Wand2 className="h-3 w-3" />
          Easy Move ({selectedTargetLabel}):
        </span>
        {selectedTarget.type === 'actor' && (
          <>
            {(
              [
                { id: 'walk-in', label: 'Walk In · चलकर आओ' },
                { id: 'walk-across', label: 'Walk Across · पार चलो' },
                { id: 'walk-out', label: 'Walk Out · जाओ' },
                { id: 'run-across', label: 'Run · दौड़ो' },
                { id: 'jump-cheer', label: 'Jump & Dance' },
              ] as Array<{ id: StoryMotionPresetId; label: string }>
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onApplyMotionPreset(p.id)}
                className="rounded-lg border border-violet-200 bg-violet-50 px-2 py-1 text-[10px] font-bold text-violet-800 transition hover:bg-violet-100 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-200 dark:hover:bg-violet-500/25"
              >
                {p.label}
              </button>
            ))}
          </>
        )}
        {selectedTarget.type === 'object' && (
          <button
            type="button"
            onClick={() => onApplyMotionPreset('drive-across')}
            className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-900 transition hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
          >
            Drive Across · गाड़ी चलाओ
          </button>
        )}
        {selectedTarget.type === 'camera' && (
          <>
            <button
              type="button"
              onClick={() => onApplyMotionPreset('cam-zoom-in')}
              className="rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 text-[10px] font-bold text-violet-800 transition hover:bg-violet-100 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-200"
            >
              Zoom In · ज़ूम इन
            </button>
            <button
              type="button"
              onClick={() => onApplyMotionPreset('cam-pan-wide')}
              className="rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 text-[10px] font-bold text-violet-800 transition hover:bg-violet-100 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-200"
            >
              Wide Reveal · वाइड
            </button>
          </>
        )}
        {selectedTargetKfCount > 0 && (
          <button
            type="button"
            onClick={() => {
              onClearTargetKeyframes();
              setSelectedKfId(null);
            }}
            className="ml-auto inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-[10px] font-bold text-red-700 hover:bg-red-100 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
          >
            <Trash2 className="h-3 w-3" />
            Clear Track
          </button>
        )}
      </div>

      {/* Multi-Track Visual Timeline (horizontally scrollable for long scenes with sticky left labels) */}
      <div className="overflow-x-auto">
        <div
          className="divide-y divide-slate-200/70 dark:divide-slate-800/70"
          style={trackMinWidthPx > 0 ? { minWidth: `${trackMinWidthPx + 132}px` } : undefined}
        >
          {/* Time Ruler Row */}
          <div className="grid grid-cols-[108px_1fr] sm:grid-cols-[132px_1fr]">
            <div className="sticky left-0 z-30 flex items-center border-r border-slate-200/70 bg-slate-50 px-2.5 py-1.5 text-[10px] font-bold text-slate-500 dark:border-slate-800/70 dark:bg-[#131B31] dark:text-slate-400">
              TIMELINE ({totalKfs} ◆)
            </div>
            <div
              ref={rulerRef}
              onPointerDown={(e) => {
                scrubFromPointer(e.clientX);
                e.currentTarget.setPointerCapture?.(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (e.buttons === 1) scrubFromPointer(e.clientX);
              }}
              className="relative h-7 cursor-ew-resize select-none bg-slate-100/80 dark:bg-[#0B1120]"
            >
              {ticks.map((t) => {
                const left = Math.min(98, (t / Math.max(0.1, durationSec)) * 100);
                return (
                  <div
                    key={t}
                    style={{ left: `${left}%` }}
                    className="absolute top-0 bottom-0 flex flex-col justify-between border-l border-slate-300 pl-1 text-[9px] font-semibold text-slate-500 dark:border-slate-700 dark:text-slate-400"
                  >
                    <span>{t}s</span>
                  </div>
                );
              })}
              <div
                style={{ left: `${playheadPct}%` }}
                className="pointer-events-none absolute top-0 bottom-0 z-20 w-0.5 bg-[#FF4D3D]"
              >
                <span className="block h-2.5 w-2.5 -translate-x-1 rounded-full bg-[#FF4D3D] shadow" />
              </div>
            </div>
          </div>

          {/* Camera Track */}
          <TimelineTrackRow
            label="Camera"
            icon={<Camera className="h-3.5 w-3.5 text-violet-500" />}
            isSelected={selectedTarget.type === 'camera'}
            rowTint="bg-violet-500/10"
            diamondClass="bg-violet-600 border-violet-700 text-white"
            keyframes={getTargetKeyframes(scene.keyframes, 'camera', 'camera')}
            durationSec={durationSec}
            playheadPct={playheadPct}
            selectedKfId={selectedKfId}
            onSelectRow={() => onSelectTarget({ type: 'camera', id: 'camera' })}
            onSelectKf={(kf) => {
              onSelectTarget({ type: 'camera', id: 'camera' });
              setSelectedKfId(kf.id);
              onScrubTime(kf.timeSec);
            }}
          />

          {/* Character Tracks (1 to 6 characters!) */}
          {actors.map((actor, idx) => (
            <TimelineTrackRow
              key={actor.id}
              label={getCharacterName(actor.characterId)}
              subLabel={actor.roleLabel}
              icon={<User className="h-3.5 w-3.5 text-slate-600 dark:text-slate-300" />}
              isSelected={selectedTarget.type === 'actor' && selectedTarget.id === actor.id}
              rowTint={ACTOR_ROW_TINTS[idx % ACTOR_ROW_TINTS.length]}
              diamondClass={ACTOR_COLORS[idx % ACTOR_COLORS.length]}
              keyframes={getTargetKeyframes(scene.keyframes, 'actor', actor.id)}
              durationSec={durationSec}
              playheadPct={playheadPct}
              selectedKfId={selectedKfId}
              onSelectRow={() => onSelectTarget({ type: 'actor', id: actor.id })}
              onSelectKf={(kf) => {
                onSelectTarget({ type: 'actor', id: actor.id });
                setSelectedKfId(kf.id);
                onScrubTime(kf.timeSec);
              }}
            />
          ))}

          {/* Vehicle / Object Tracks */}
          {scene.objects.map((obj) => {
            const preset = getStageObjectPreset(obj.type);
            return (
              <TimelineTrackRow
                key={obj.id}
                label={preset.label}
                icon={<Car className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />}
                isSelected={selectedTarget.type === 'object' && selectedTarget.id === obj.id}
                rowTint="bg-amber-500/10"
                diamondClass="bg-amber-500 border-amber-600 text-white"
                keyframes={getTargetKeyframes(scene.keyframes, 'object', obj.id)}
                durationSec={durationSec}
                playheadPct={playheadPct}
                selectedKfId={selectedKfId}
                onSelectRow={() => onSelectTarget({ type: 'object', id: obj.id })}
                onSelectKf={(kf) => {
                  onSelectTarget({ type: 'object', id: obj.id });
                  setSelectedKfId(kf.id);
                  onScrubTime(kf.timeSec);
                }}
              />
            );
          })}

          {/* Dialogues Visual Bar Track */}
          <div className="grid grid-cols-[108px_1fr] sm:grid-cols-[132px_1fr]">
            <div className="sticky left-0 z-20 flex items-center gap-1.5 border-r border-slate-200/70 bg-slate-50 px-2.5 py-2 text-[11px] font-semibold text-slate-600 dark:border-slate-800/70 dark:bg-[#131B31] dark:text-slate-300">
              <MessageSquare className="h-3.5 w-3.5 shrink-0 text-blue-500" />
              <span className="truncate">Audio / Lines</span>
            </div>
            <div className="relative h-9 bg-blue-500/5">
              {dialogueSpans.map((sp) => {
                const left = Math.min(98, (sp.start / Math.max(0.1, durationSec)) * 100);
                const width = Math.max(4, Math.min(100 - left, ((sp.end - sp.start) / Math.max(0.1, durationSec)) * 100));
                return (
                  <div
                    key={sp.id}
                    onClick={() => onScrubTime(snapTimeSec(sp.start))}
                    style={{ left: `${left}%`, width: `${width}%` }}
                    title={sp.label}
                    className="absolute top-1.5 bottom-1.5 cursor-pointer overflow-hidden rounded-md bg-blue-500/80 px-1.5 text-[9px] leading-6 font-bold text-white shadow-sm hover:bg-blue-600"
                  >
                    <span className="truncate">{sp.label}</span>
                  </div>
                );
              })}
              <div
                style={{ left: `${playheadPct}%` }}
                className="pointer-events-none absolute top-0 bottom-0 z-10 w-0.5 bg-[#FF4D3D]/80"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Selected Keyframe Full Quick Editor Bar */}
      {selectedKf ? (
        <div className="space-y-2 border-t border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] dark:border-slate-800 dark:bg-[#131B31]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 font-bold text-slate-900 dark:text-white">
              <Diamond className="h-3 w-3 fill-[#FF4D3D] text-[#FF4D3D]" />
              Keyframe @ {selectedKf.timeSec.toFixed(1)}s
            </span>

            {selectedKf.targetType === 'actor' && (
              <>
                <select
                  aria-label="Keyframe action"
                  value={selectedKf.action ?? 'stand'}
                  onChange={(e) => onUpdateKeyframe(selectedKf.id, { action: e.target.value as ActionType })}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold dark:border-slate-700 dark:bg-[#0E1528]"
                >
                  {ACTION_PRESETS.map((a) => (
                    <option key={a.id} value={a.id}>{a.label}</option>
                  ))}
                </select>
                <select
                  aria-label="Keyframe reaction"
                  value={selectedKf.reaction ?? 'funny'}
                  onChange={(e) => onUpdateKeyframe(selectedKf.id, { reaction: e.target.value as ReactionType })}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold dark:border-slate-700 dark:bg-[#0E1528]"
                >
                  {REACTION_PRESETS.map((r) => (
                    <option key={r.id} value={r.id}>{r.label}</option>
                  ))}
                </select>
              </>
            )}

            {selectedKf.targetType === 'camera' && (
              <select
                aria-label="Keyframe camera shot"
                value={selectedKf.cameraShot ?? scene.cameraShot}
                onChange={(e) => onUpdateKeyframe(selectedKf.id, { cameraShot: e.target.value as CameraShotType })}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold dark:border-slate-700 dark:bg-[#0E1528]"
              >
                {CAMERA_SHOT_PRESETS.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            )}

            <select
              aria-label="Keyframe easing"
              value={selectedKf.easing}
              onChange={(e) => onUpdateKeyframe(selectedKf.id, { easing: e.target.value as StoryKeyframeEasing })}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold dark:border-slate-700 dark:bg-[#0E1528]"
            >
              <option value="easeInOut">Smooth</option>
              <option value="linear">Steady</option>
              <option value="easeOut">Slow Stop</option>
              <option value="hold">Snap / Hold</option>
            </select>

            <button
              type="button"
              onClick={() => {
                onDeleteKeyframe(selectedKf.id);
                setSelectedKfId(null);
              }}
              className="ml-auto inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-700 hover:bg-red-100 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300"
            >
              <Trash2 className="h-3 w-3" />
              Delete
            </button>
          </div>

          {selectedKf.targetType !== 'camera' && (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              <label className="flex flex-col gap-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                <span>X ({(selectedKf.x ?? 0).toFixed(2)})</span>
                <input
                  type="range"
                  min={-4.0}
                  max={4.0}
                  step={0.05}
                  value={selectedKf.x ?? 0}
                  onChange={(e) => onUpdateKeyframe(selectedKf.id, { x: Number(e.target.value) })}
                  className="w-full accent-[#FF4D3D]"
                />
              </label>
              {selectedKf.targetType === 'actor' && (
                <label className="flex flex-col gap-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                  <span>Y ({(selectedKf.y ?? 0).toFixed(2)})</span>
                  <input
                    type="range"
                    min={-0.5}
                    max={2.0}
                    step={0.02}
                    value={selectedKf.y ?? 0}
                    onChange={(e) => onUpdateKeyframe(selectedKf.id, { y: Number(e.target.value) })}
                    className="w-full accent-[#FF4D3D]"
                  />
                </label>
              )}
              <label className="flex flex-col gap-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                <span>Z ({(selectedKf.z ?? 0).toFixed(2)})</span>
                <input
                  type="range"
                  min={-3.5}
                  max={2.5}
                  step={0.05}
                  value={selectedKf.z ?? 0}
                  onChange={(e) => onUpdateKeyframe(selectedKf.id, { z: Number(e.target.value) })}
                  className="w-full accent-[#FF4D3D]"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                <span>Rot ({Math.round(((selectedKf.rotY ?? 0) * 180) / Math.PI)}°)</span>
                <input
                  type="range"
                  min={-Math.PI}
                  max={Math.PI}
                  step={0.05}
                  value={selectedKf.rotY ?? 0}
                  onChange={(e) => onUpdateKeyframe(selectedKf.id, { rotY: Number(e.target.value) })}
                  className="w-full accent-[#FF4D3D]"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                <span>Size ({(selectedKf.scale ?? 1).toFixed(2)}×)</span>
                <input
                  type="range"
                  min={0.45}
                  max={2.0}
                  step={0.02}
                  value={selectedKf.scale ?? 1}
                  onChange={(e) => onUpdateKeyframe(selectedKf.id, { scale: Number(e.target.value) })}
                  className="w-full accent-[#FF4D3D]"
                />
              </label>
            </div>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-1.5 border-t border-slate-200 bg-slate-50/70 px-3 py-1.5 text-[10px] text-slate-500 dark:border-slate-800 dark:bg-[#131B31]/70 dark:text-slate-400">
          <Sparkles className="h-3 w-3 text-[#FF4D3D]" />
          <span>
            टिप: समय बढ़ाने के लिए ऊपर <strong>+5s / +10s / +30s</strong> दबाएँ, और किसी भी कैरेक्टर को चुनकर <strong>Easy Move</strong> या <strong>+ Keyframe</strong> लगाएँ।
          </span>
        </div>
      )}
    </div>
  );
};

interface TimelineTrackRowProps {
  label: string;
  subLabel?: string;
  icon: React.ReactNode;
  isSelected: boolean;
  rowTint: string;
  diamondClass: string;
  keyframes: StoryKeyframe[];
  durationSec: number;
  playheadPct: number;
  selectedKfId: string | null;
  onSelectRow: () => void;
  onSelectKf: (kf: StoryKeyframe) => void;
}

const TimelineTrackRow: React.FC<TimelineTrackRowProps> = ({
  label,
  subLabel,
  icon,
  isSelected,
  rowTint,
  diamondClass,
  keyframes,
  durationSec,
  playheadPct,
  selectedKfId,
  onSelectRow,
  onSelectKf,
}) => {
  return (
    <div className="grid grid-cols-[108px_1fr] sm:grid-cols-[132px_1fr]">
      <button
        type="button"
        onClick={onSelectRow}
        className={`sticky left-0 z-20 flex items-center gap-1.5 border-r border-slate-200/70 px-2.5 py-2 text-left transition dark:border-slate-800/70 ${
          isSelected
            ? 'bg-slate-900 text-white dark:bg-[#7C3AED] dark:text-white'
            : 'bg-slate-50 text-slate-700 hover:bg-slate-100 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]'
        }`}
      >
        <span className="shrink-0">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[11px] font-bold">{label}</span>
          {subLabel && (
            <span className={`block truncate text-[9px] ${isSelected ? 'text-white/80' : 'text-slate-400'}`}>
              {subLabel}
            </span>
          )}
        </span>
      </button>

      <div
        onClick={onSelectRow}
        className={`relative h-10 cursor-pointer ${rowTint} ${
          isSelected ? 'ring-1 ring-inset ring-[#7C3AED]/40' : ''
        }`}
      >
        {/* Connecting bar between first and last keyframe so motion path duration is visually clear */}
        {keyframes.length >= 2 && (
          <div
            style={{
              left: `${(keyframes[0].timeSec / Math.max(0.1, durationSec)) * 100}%`,
              width: `${Math.max(
                2,
                ((keyframes[keyframes.length - 1].timeSec - keyframes[0].timeSec) /
                  Math.max(0.1, durationSec)) *
                  100
              )}%`,
            }}
            className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-current opacity-20"
          />
        )}

        {keyframes.map((kf) => {
          const left = Math.min(97, Math.max(2, (kf.timeSec / Math.max(0.1, durationSec)) * 100));
          const active = selectedKfId === kf.id;
          return (
            <button
              key={kf.id}
              type="button"
              title={`${kf.timeSec.toFixed(1)}s ${kf.action ?? kf.cameraShot ?? ''}`}
              onClick={(e) => {
                e.stopPropagation();
                onSelectKf(kf);
              }}
              style={{ left: `${left}%` }}
              className={`absolute top-1/2 z-10 flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 rotate-45 items-center justify-center rounded-[4px] border shadow-sm transition-transform hover:scale-125 ${diamondClass} ${
                active ? 'scale-125 ring-2 ring-white dark:ring-slate-900' : ''
              }`}
            >
              <span className="h-1.5 w-1.5 -rotate-45 rounded-full bg-white/90" />
            </button>
          );
        })}

        <div
          style={{ left: `${playheadPct}%` }}
          className="pointer-events-none absolute top-0 bottom-0 z-10 w-0.5 bg-[#FF4D3D]/80"
        />
      </div>
    </div>
  );
};
