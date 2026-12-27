import type {
  ActionType,
  CameraShotType,
  CharacterStagePlacement,
  ReactionType,
  StageObjectPlacement,
  StoryExtraActor,
  StoryKeyframe,
  StoryKeyframeEasing,
  StoryKeyframeTargetType,
  StoryScene,
} from '../types/talk3d';

export const MAX_EXTRA_STORY_ACTORS = 4; // Lead + Partner + 4 extra = up to 6 characters per scene
export const DEFAULT_SILENT_SCENE_DURATION_SEC = 6.0;
export const DEFAULT_BLANK_SCENE_DURATION_SEC = 10.0;
export const MIN_STORY_SCENE_DURATION_SEC = 2.5;
export const MAX_STORY_SCENE_DURATION_SEC = 300.0;

export function clampSceneDurationSec(sec: number): number {
  if (!Number.isFinite(sec)) return DEFAULT_BLANK_SCENE_DURATION_SEC;
  return Math.min(
    MAX_STORY_SCENE_DURATION_SEC,
    Math.max(MIN_STORY_SCENE_DURATION_SEC, Number(sec.toFixed(1)))
  );
}

export interface ResolvedActorKeyframeState {
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  action: ActionType;
  reaction: ReactionType;
  hasKeyframes: boolean;
}

export interface ResolvedStorySceneFrame {
  timeSec: number;
  cameraShot: CameraShotType;
  actors: Record<string, ResolvedActorKeyframeState>;
  objects: StageObjectPlacement[];
}

export type StoryMotionPresetId =
  | 'walk-in'
  | 'walk-out'
  | 'walk-across'
  | 'run-across'
  | 'drive-across'
  | 'jump-cheer'
  | 'cam-zoom-in'
  | 'cam-pan-wide';

export function snapTimeSec(timeSec: number): number {
  return Math.max(0, Number((Math.round(timeSec * 10) / 10).toFixed(1)));
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function applyEasing(u: number, easing: StoryKeyframeEasing): number {
  const t = clamp(u, 0, 1);
  if (easing === 'hold') return 0;
  if (easing === 'easeInOut') {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }
  if (easing === 'easeOut') {
    return 1 - Math.pow(1 - t, 2);
  }
  return t;
}

/** Shortest-angle interpolation in radians so characters turn smoothly instead of spinning 350°. */
function lerpAngleRad(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function getTargetKeyframes(
  keyframes: StoryKeyframe[] | undefined,
  targetType: StoryKeyframeTargetType,
  targetId: string
): StoryKeyframe[] {
  if (!keyframes || keyframes.length === 0) return [];
  return keyframes
    .filter((k) => k.targetType === targetType && k.targetId === targetId)
    .sort((a, b) => a.timeSec - b.timeSec);
}

/** Inserts or updates a keyframe on the same target at the snapped timestamp. */
export function upsertStoryKeyframe(
  existing: StoryKeyframe[] | undefined,
  kf: Omit<StoryKeyframe, 'id'> & { id?: string }
): StoryKeyframe[] {
  const list = [...(existing ?? [])];
  const t = snapTimeSec(kf.timeSec);
  const idx = list.findIndex(
    (item) =>
      item.targetType === kf.targetType &&
      item.targetId === kf.targetId &&
      Math.abs(item.timeSec - t) < 0.06
  );
  const normalized: StoryKeyframe = {
    ...kf,
    id: kf.id ?? (idx >= 0 ? list[idx].id : `kf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
    timeSec: t,
  };
  if (idx >= 0) {
    list[idx] = { ...list[idx], ...normalized };
  } else {
    list.push(normalized);
  }
  return list.sort((a, b) => a.timeSec - b.timeSec);
}

export function removeStoryKeyframe(
  existing: StoryKeyframe[] | undefined,
  keyframeId: string
): StoryKeyframe[] {
  if (!existing) return [];
  return existing.filter((k) => k.id !== keyframeId);
}

export function clearTargetKeyframes(
  existing: StoryKeyframe[] | undefined,
  targetType: StoryKeyframeTargetType,
  targetId: string
): StoryKeyframe[] {
  if (!existing) return [];
  return existing.filter((k) => !(k.targetType === targetType && k.targetId === targetId));
}

function interpolateProp<T extends number>(
  frames: StoryKeyframe[],
  timeSec: number,
  getter: (k: StoryKeyframe) => T | undefined,
  fallback: number,
  isAngle = false
): number {
  const withVal = frames.filter((k) => typeof getter(k) === 'number');
  if (withVal.length === 0) return fallback;
  if (timeSec <= withVal[0].timeSec) return getter(withVal[0]) as number;
  const last = withVal[withVal.length - 1];
  if (timeSec >= last.timeSec) return getter(last) as number;

  for (let i = 0; i < withVal.length - 1; i++) {
    const k0 = withVal[i];
    const k1 = withVal[i + 1];
    if (timeSec >= k0.timeSec && timeSec <= k1.timeSec) {
      const span = Math.max(0.0001, k1.timeSec - k0.timeSec);
      const u = applyEasing((timeSec - k0.timeSec) / span, k0.easing);
      const v0 = getter(k0) as number;
      const v1 = getter(k1) as number;
      return isAngle ? lerpAngleRad(v0, v1, u) : lerp(v0, v1, u);
    }
  }
  return fallback;
}

function sampleSteppedProp<T>(
  frames: StoryKeyframe[],
  timeSec: number,
  getter: (k: StoryKeyframe) => T | undefined,
  fallback: T
): T {
  let out = fallback;
  let foundBefore = false;
  for (const k of frames) {
    const v = getter(k);
    if (v === undefined) continue;
    if (k.timeSec <= timeSec + 0.01) {
      out = v;
      foundBefore = true;
    } else if (!foundBefore) {
      return v;
    } else {
      break;
    }
  }
  return out;
}

export function resolveActorKeyframeState(
  targetId: string,
  basePlacement: CharacterStagePlacement,
  baseAction: ActionType,
  baseReaction: ReactionType,
  keyframes: StoryKeyframe[] | undefined,
  timeSec: number
): ResolvedActorKeyframeState {
  const frames = getTargetKeyframes(keyframes, 'actor', targetId);
  if (frames.length === 0) {
    return {
      x: basePlacement.x,
      y: basePlacement.y ?? 0,
      z: basePlacement.z,
      rotY: basePlacement.rotY,
      scale: clamp(basePlacement.scale ?? 1, 0.45, 2.0),
      action: baseAction,
      reaction: baseReaction,
      hasKeyframes: false,
    };
  }

  return {
    x: interpolateProp(frames, timeSec, (k) => k.x, basePlacement.x),
    y: interpolateProp(frames, timeSec, (k) => k.y, basePlacement.y ?? 0),
    z: interpolateProp(frames, timeSec, (k) => k.z, basePlacement.z),
    rotY: interpolateProp(frames, timeSec, (k) => k.rotY, basePlacement.rotY, true),
    scale: clamp(interpolateProp(frames, timeSec, (k) => k.scale, basePlacement.scale ?? 1), 0.45, 2.0),
    action: sampleSteppedProp(frames, timeSec, (k) => k.action, baseAction),
    reaction: sampleSteppedProp(frames, timeSec, (k) => k.reaction, baseReaction),
    hasKeyframes: true,
  };
}

export function resolveObjectKeyframeState(
  obj: StageObjectPlacement,
  keyframes: StoryKeyframe[] | undefined,
  timeSec: number
): StageObjectPlacement {
  const frames = getTargetKeyframes(keyframes, 'object', obj.id);
  if (frames.length === 0) return obj;

  return {
    ...obj,
    x: interpolateProp(frames, timeSec, (k) => k.x, obj.x),
    z: interpolateProp(frames, timeSec, (k) => k.z, obj.z),
    rotationY: interpolateProp(frames, timeSec, (k) => k.rotY, obj.rotationY, true),
    scale: clamp(interpolateProp(frames, timeSec, (k) => k.scale, obj.scale), 0.4, 2.6),
    driving: sampleSteppedProp(frames, timeSec, (k) => k.driving, obj.driving),
  };
}

export function resolveCameraKeyframeShot(
  baseShot: CameraShotType,
  keyframes: StoryKeyframe[] | undefined,
  timeSec: number
): CameraShotType {
  const frames = getTargetKeyframes(keyframes, 'camera', 'camera');
  if (frames.length === 0) return baseShot;
  return sampleSteppedProp(frames, timeSec, (k) => k.cameraShot, baseShot);
}

/**
 * Evaluates the entire Story Mode scene (camera, lead, partner, extra actors, and all objects/vehicles)
 * at any timeline timestamp `timeSec`. Used identically by both live preview scrubbing AND video export!
 */
export function resolveStorySceneFrame(
  scene: StoryScene,
  timeSec: number
): ResolvedStorySceneFrame {
  const kfs = scene.keyframes;
  const actors: Record<string, ResolvedActorKeyframeState> = {
    lead: resolveActorKeyframeState(
      'lead',
      scene.leadPlacement,
      scene.leadAction,
      scene.leadReaction,
      kfs,
      timeSec
    ),
  };

  if (scene.partnerEnabled) {
    actors.partner = resolveActorKeyframeState(
      'partner',
      scene.partnerPlacement,
      scene.partnerAction,
      scene.partnerReaction,
      kfs,
      timeSec
    );
  }

  for (const extra of scene.extraActors ?? []) {
    actors[extra.id] = resolveActorKeyframeState(
      extra.id,
      extra.placement,
      extra.action,
      extra.reaction,
      kfs,
      timeSec
    );
  }

  return {
    timeSec,
    cameraShot: resolveCameraKeyframeShot(scene.cameraShot, kfs, timeSec),
    actors,
    objects: scene.objects.map((o) => resolveObjectKeyframeState(o, kfs, timeSec)),
  };
}

/**
 * Computes effective scene duration (used by Timeline ruler, scene preview, and video export).
 */
export function getStorySceneDurationSec(
  scene: StoryScene,
  audioDurationOverrideSec?: number
): number {
  let maxKf = 0;
  for (const k of scene.keyframes ?? []) {
    if (k.timeSec > maxKf) maxKf = k.timeSec;
  }

  let dialogueSum = 0;
  if (typeof audioDurationOverrideSec === 'number' && audioDurationOverrideSec > 0) {
    dialogueSum = audioDurationOverrideSec;
  } else if (scene.dialogues.length > 0) {
    for (let i = 0; i < scene.dialogues.length; i++) {
      dialogueSum += Math.max(0.8, scene.dialogues[i].durationSec ?? 2.4);
      if (i < scene.dialogues.length - 1) dialogueSum += 0.25;
    }
  }

  const base = Math.max(
    scene.sceneDurationSec ?? 0,
    dialogueSum,
    maxKf > 0 ? maxKf + 0.5 : 0,
    scene.dialogues.length === 0 ? DEFAULT_SILENT_SCENE_DURATION_SEC : MIN_STORY_SCENE_DURATION_SEC
  );
  return clamp(Number(base.toFixed(1)), MIN_STORY_SCENE_DURATION_SEC, MAX_STORY_SCENE_DURATION_SEC);
}

/**
 * Generates clean, beginner-friendly keyframe animations with 1 tap!
 * Replaces the target's existing keyframes with a smooth cinematic path.
 */
export function applyMotionPresetKeyframes(
  existing: StoryKeyframe[] | undefined,
  preset: StoryMotionPresetId,
  targetId: string,
  opts: {
    durationSec: number;
    baseX?: number;
    baseY?: number;
    baseZ?: number;
    baseScale?: number;
    baseReaction?: ReactionType;
  }
): StoryKeyframe[] {
  const dur = Math.max(2.5, opts.durationSec);
  const y = opts.baseY ?? 0;
  const z = opts.baseZ ?? 0;
  const scale = opts.baseScale ?? 1;
  const rx = opts.baseReaction ?? 'funny';
  const mid = snapTimeSec(dur * 0.55);
  const end = snapTimeSec(Math.max(1.5, dur - 0.3));
  const uid = () => `kf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  if (preset === 'cam-zoom-in' || preset === 'cam-pan-wide') {
    const cleaned = clearTargetKeyframes(existing, 'camera', 'camera');
    const added: StoryKeyframe[] =
      preset === 'cam-zoom-in'
        ? [
            { id: uid(), targetType: 'camera', targetId: 'camera', timeSec: 0, easing: 'hold', cameraShot: 'fullbody' },
            { id: uid(), targetType: 'camera', targetId: 'camera', timeSec: mid, easing: 'hold', cameraShot: 'closeup' },
          ]
        : [
            { id: uid(), targetType: 'camera', targetId: 'camera', timeSec: 0, easing: 'hold', cameraShot: 'closeup' },
            { id: uid(), targetType: 'camera', targetId: 'camera', timeSec: mid, easing: 'hold', cameraShot: 'fullbody' },
          ];
    return [...cleaned, ...added].sort((a, b) => a.timeSec - b.timeSec);
  }

  if (preset === 'drive-across') {
    const cleaned = clearTargetKeyframes(existing, 'object', targetId);
    const added: StoryKeyframe[] = [
      { id: uid(), targetType: 'object', targetId, timeSec: 0, easing: 'easeInOut', x: -2.8, z, rotY: Math.PI / 2, scale, driving: true },
      { id: uid(), targetType: 'object', targetId, timeSec: end, easing: 'hold', x: 2.8, z, rotY: Math.PI / 2, scale, driving: false },
    ];
    return [...cleaned, ...added].sort((a, b) => a.timeSec - b.timeSec);
  }

  const cleaned = clearTargetKeyframes(existing, 'actor', targetId);
  const x0 = opts.baseX ?? 0;
  let added: StoryKeyframe[] = [];

  if (preset === 'walk-in') {
    added = [
      { id: uid(), targetType: 'actor', targetId, timeSec: 0, easing: 'easeOut', x: -2.4, y, z, rotY: Math.PI / 2, scale, action: 'walk', reaction: rx },
      { id: uid(), targetType: 'actor', targetId, timeSec: mid, easing: 'hold', x: x0, y, z, rotY: 0, scale, action: 'wave', reaction: 'funny' },
    ];
  } else if (preset === 'walk-out') {
    added = [
      { id: uid(), targetType: 'actor', targetId, timeSec: 0, easing: 'easeInOut', x: x0, y, z, rotY: Math.PI / 2, scale, action: 'walk', reaction: rx },
      { id: uid(), targetType: 'actor', targetId, timeSec: end, easing: 'hold', x: 2.6, y, z, rotY: Math.PI / 2, scale, action: 'stand', reaction: rx },
    ];
  } else if (preset === 'walk-across') {
    added = [
      { id: uid(), targetType: 'actor', targetId, timeSec: 0, easing: 'linear', x: -2.4, y, z, rotY: Math.PI / 2, scale, action: 'walk', reaction: rx },
      { id: uid(), targetType: 'actor', targetId, timeSec: end, easing: 'hold', x: 2.4, y, z, rotY: 0, scale, action: 'stand', reaction: 'love' },
    ];
  } else if (preset === 'run-across') {
    added = [
      { id: uid(), targetType: 'actor', targetId, timeSec: 0, easing: 'linear', x: -2.6, y, z, rotY: Math.PI / 2, scale, action: 'run', reaction: 'shocked' },
      { id: uid(), targetType: 'actor', targetId, timeSec: snapTimeSec(Math.max(1.2, dur * 0.7)), easing: 'hold', x: 2.5, y, z, rotY: Math.PI / 2, scale, action: 'stand', reaction: 'laughing' },
    ];
  } else if (preset === 'jump-cheer') {
    const t1 = snapTimeSec(dur * 0.25);
    const t2 = snapTimeSec(dur * 0.55);
    added = [
      { id: uid(), targetType: 'actor', targetId, timeSec: 0, easing: 'easeOut', x: x0, y, z, rotY: 0, scale, action: 'stand', reaction: rx },
      { id: uid(), targetType: 'actor', targetId, timeSec: t1, easing: 'easeInOut', x: x0, y: y + 0.35, z, rotY: 0, scale, action: 'jump', reaction: 'party' },
      { id: uid(), targetType: 'actor', targetId, timeSec: t2, easing: 'hold', x: x0, y, z, rotY: 0, scale, action: 'dance', reaction: 'laughing' },
    ];
  }

  return [...cleaned, ...added].sort((a, b) => a.timeSec - b.timeSec);
}

export interface SceneActorSummary {
  id: string;
  roleLabel: string;
  characterId: string;
  isLead?: boolean;
  isPartner?: boolean;
  isExtra?: boolean;
}

export function getSceneActorsList(scene: StoryScene): SceneActorSummary[] {
  const list: SceneActorSummary[] = [
    { id: 'lead', roleLabel: 'Model 1', characterId: scene.leadCharacterId, isLead: true },
  ];
  if (scene.partnerEnabled) {
    list.push({ id: 'partner', roleLabel: 'Model 2', characterId: scene.partnerCharacterId, isPartner: true });
  }
  (scene.extraActors ?? []).forEach((a: StoryExtraActor, i: number) => {
    list.push({
      id: a.id,
      roleLabel: a.label || `Model ${i + 3}`,
      characterId: a.characterId,
      isExtra: true,
    });
  });
  return list;
}

export function resolveDialogueSpeakerId(
  line: { speaker: 'left' | 'right'; speakerId?: string }
): string {
  if (line.speakerId) return line.speakerId;
  return line.speaker === 'right' ? 'partner' : 'lead';
}
