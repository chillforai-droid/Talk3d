import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Car,
  Copy,
  Download,
  Film,
  FolderOpen,
  ImagePlus,
  Loader2,
  Lock,
  MessageSquare,
  Mic,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  Sofa,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import type {
  ActionType,
  AspectRatio,
  CameraBehaviorMode,
  CharacterConfig,
  CharacterStagePlacement,
  CreditWalletState,
  CustomBackgroundConfig,
  CustomRigModel,
  DuetConfig,
  ExportQuality,
  LightingMoodId,
  MusicMood,
  PropType,
  ReactionType,
  RealOutfitId,
  StageObjectPlacement,
  StageObjectType,
  StoryDialogueLine,
  StoryExtraActor,
  StoryKeyframe,
  StoryKeyframeTargetType,
  StoryProject,
  StoryScene,
  SubtitleSegment,
  SubtitleStyle,
  TtsVoiceItem,
  VisemeFrame,
} from '../types/talk3d';
import {
  ACTION_PRESETS,
  BACKGROUND_PRESETS,
  CAMERA_SHOT_PRESETS,
  CHARACTERS,
  LIGHTING_MOOD_PRESETS,
  PROP_PRESETS,
  REACTION_PRESETS,
  REAL_OUTFIT_PRESETS,
  applyAppearanceOverride,
  customRigToCharacterConfig,
  getBackgroundById,
  getCharacterById,
  isSeatedActionType,
  isSubscriptionActive,
  resolveSceneCharacterPlacement,
} from '../config/appConfig';
import {
  STAGE_OBJECT_PRESETS,
  STORY_TEMPLATES,
  createBlankScene,
  createBlankStoryProject,
  getStageObjectPreset,
} from '../config/storyPresets';
import { TalkingStage3D } from './TalkingStage3D';
import {
  deleteLocalStory,
  loadLocalStories,
  saveLocalStories,
} from '../services/localMediaStore';
import {
  fetchTtsVoices,
  getTtsConfigStatus,
  synthesizeTtsSpeech,
} from '../services/ttsService';
import {
  buildIdempotencyKey,
  commitCredits,
  releaseCredits,
  reserveCredits,
} from '../services/billingService';
import { analyzeAudioBufferToVisemeTimeline } from '../engine/lipSyncEngine';
import { exportFullStoryVideo } from '../engine/storyVideoExporter';
import { detectReactionFromDialogue } from '../engine/dialogueReactionEngine';
import {
  MAX_EXTRA_STORY_ACTORS,
  applyMotionPresetKeyframes,
  clampSceneDurationSec,
  clearTargetKeyframes,
  getSceneActorsList,
  getStorySceneDurationSec,
  getTargetKeyframes,
  removeStoryKeyframe,
  resolveDialogueSpeakerId,
  snapTimeSec,
  upsertStoryKeyframe,
  type StoryMotionPresetId,
} from '../engine/storyKeyframeEngine';
import { StoryTimelineEditor } from './StoryTimelineEditor';
import { pickSupportedAudioMimeType } from '../engine/voiceRecorder';

type InspectorTab = 'scene' | 'cast' | 'objects' | 'dialogues' | 'audio';

export interface StoryModeViewProps {
  customModels: CustomRigModel[];
  remoteModels?: CharacterConfig[];
  wallet: CreditWalletState | null;
  onWalletUpdated: (wallet: CreditWalletState) => void;
  onOpenPlans: () => void;
}

const FALLBACK_VOICES: TtsVoiceItem[] = [
  { id: 'hi-IN-MadhurNeural', name: 'Madhur (Hindi Male)', language: 'Hindi', languageCode: 'hi-IN', gender: 'Male' },
  { id: 'hi-IN-SwaraNeural', name: 'Swara (Hindi Female)', language: 'Hindi', languageCode: 'hi-IN', gender: 'Female' },
  { id: 'en-IN-PrabhatNeural', name: 'Prabhat (English India Male)', language: 'English', languageCode: 'en-IN', gender: 'Male' },
  { id: 'en-IN-NeerjaNeural', name: 'Neerja (English India Female)', language: 'English', languageCode: 'en-IN', gender: 'Female' },
];

const QUICK_COLORS = [
  '#DC2626',
  '#2563EB',
  '#16A34A',
  '#F59E0B',
  '#7C3AED',
  '#0D9488',
  '#8B5A2B',
  '#1E293B',
  '#DB2777',
  '#CBD5E1',
];

function decodeBlobToAudioBuffer(blob: Blob): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    blob
      .arrayBuffer()
      .then((ab) => ctx.decodeAudioData(ab.slice(0)))
      .then((buf) => {
        void ctx.close().catch(() => {});
        resolve(buf);
      })
      .catch((err) => {
        void ctx.close().catch(() => {});
        reject(err);
      });
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load background image.'));
    img.src = src;
  });
}

export const StoryModeView: React.FC<StoryModeViewProps> = ({
  customModels,
  remoteModels = [],
  wallet,
  onWalletUpdated,
  onOpenPlans,
}) => {
  const isSubscribed = isSubscriptionActive(wallet);
  const videoCreditCost = wallet?.costs?.videoGeneration ?? 20;
  const hasEnoughStoryCredits = !wallet || wallet.availableCredits >= videoCreditCost;

  const [savedStories, setSavedStories] = useState<StoryProject[]>(() => loadLocalStories());
  const [project, setProject] = useState<StoryProject>(() => {
    const existing = loadLocalStories();
    if (existing.length > 0 && existing[0].scenes?.length > 0) return existing[0];
    return STORY_TEMPLATES[0].createProject();
  });
  const [activeSceneId, setActiveSceneId] = useState<string>(
    () => project.scenes[0]?.id ?? ''
  );
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('objects');
  const [objectCategory, setObjectCategory] = useState<'all' | 'vehicle' | 'furniture' | 'home' | 'village'>('all');
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [selectedActor, setSelectedActor] = useState<'lead' | 'partner' | null>('lead');
  const [selectedExtraActorId, setSelectedExtraActorId] = useState<string | null>(null);
  const [timelineScrubTime, setTimelineScrubTime] = useState<number>(0);
  const [timelineTarget, setTimelineTarget] = useState<{ type: StoryKeyframeTargetType; id: string }>({
    type: 'actor',
    id: 'lead',
  });
  const [showScratchSetup, setShowScratchSetup] = useState(false);
  const [scratchTitle, setScratchTitle] = useState('मेरी नई कहानी');
  const [scratchRatio, setScratchRatio] = useState<AspectRatio>('9:16');
  const [scratchBgId, setScratchBgId] = useState('cartoon-studio');
  const [scratchDuration, setScratchDuration] = useState(15);
  const [scratchPartner, setScratchPartner] = useState(false);
  const [confirmDeleteStoryId, setConfirmDeleteStoryId] = useState<string | null>(null);
  const [showSavedDrawer, setShowSavedDrawer] = useState(false);
  const [cameraBehaviorMode, setCameraBehaviorMode] = useState<CameraBehaviorMode>(() => {
    try {
      const savedMode = window.localStorage.getItem('talk3d:camera-mode-v1');
      if (savedMode === 'smooth-auto' || savedMode === 'podcast-cut' || savedMode === 'static') {
        return savedMode;
      }
      const saved = window.localStorage.getItem('talk3d:auto-camera-movement-v1');
      if (saved === '0' || saved === 'false') return 'static';
    } catch {
      // Ignore storage errors
    }
    return 'smooth-auto';
  });
  const autoCameraMovement = cameraBehaviorMode !== 'static';
  useEffect(() => {
    try {
      window.localStorage.setItem('talk3d:camera-mode-v1', cameraBehaviorMode);
      window.localStorage.setItem('talk3d:auto-camera-movement-v1', autoCameraMovement ? 'true' : 'false');
    } catch {
      // Ignore storage errors
    }
  }, [cameraBehaviorMode, autoCameraMovement]);

  const [lightingMood, setLightingMood] = useState<LightingMoodId>(() => {
    try {
      const saved = window.localStorage.getItem('talk3d:lighting-mood-v1');
      if (saved === 'auto' || saved === 'day' || saved === 'sunset' || saved === 'cozy' || saved === 'neon' || saved === 'studio') {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'auto';
  });
  useEffect(() => {
    try {
      window.localStorage.setItem('talk3d:lighting-mood-v1', lightingMood);
    } catch {
      // Ignore storage errors
    }
  }, [lightingMood]);

  const [sceneAmbienceEnabled, setSceneAmbienceEnabled] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('talk3d:scene-ambience-v1');
      if (saved === '0' || saved === 'false') return false;
    } catch {
      // Ignore storage errors
    }
    return true;
  });
  useEffect(() => {
    try {
      window.localStorage.setItem('talk3d:scene-ambience-v1', sceneAmbienceEnabled ? 'true' : 'false');
    } catch {
      // Ignore storage errors
    }
  }, [sceneAmbienceEnabled]);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Audio cache per dialogue line (in-memory AudioBuffer + blob URL)
  const lineBuffersRef = useRef<Map<string, AudioBuffer>>(new Map());
  const [lineAudioReadyIds, setLineAudioReadyIds] = useState<Set<string>>(() => new Set());
  const [busyLineId, setBusyLineId] = useState<string | null>(null);
  const [recordingLineId, setRecordingLineId] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const playStartWallRef = useRef<number>(0);

  // Voices list from existing HostStack TTS service
  const [voices, setVoices] = useState<TtsVoiceItem[]>(FALLBACK_VOICES);

  // Live preview playback state
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [previewVisemes, setPreviewVisemes] = useState<VisemeFrame[]>([]);
  const [previewSubs, setPreviewSubs] = useState<SubtitleSegment[]>([]);
  const [previewPlayingFull, setPreviewPlayingFull] = useState(false);
  const previewTimerRef = useRef<number | null>(null);
  const [activePreviewSpeakerId, setActivePreviewSpeakerId] = useState<string | null>(null);

  // Custom uploaded background image elements cached by sceneId
  const [customBgImages, setCustomBgImages] = useState<Record<string, HTMLImageElement>>({});

  // Full story export state
  const [isExporting, setIsExporting] = useState(false);
  const [exportPct, setExportPct] = useState(0);
  const [exportStage, setExportStage] = useState('');
  const [exportUrl, setExportUrl] = useState<string | null>(null);
  const [exportExt, setExportExt] = useState<'mp4' | 'webm'>('mp4');
  const exportAbortRef = useRef<AbortController | null>(null);

  const bgFileInputRef = useRef<HTMLInputElement | null>(null);
  const lineAudioInputRef = useRef<HTMLInputElement | null>(null);
  const pendingUploadLineIdRef = useRef<string | null>(null);

  const allCharacters = useMemo(() => {
    const customChars = customModels.map(customRigToCharacterConfig);
    return [...CHARACTERS, ...customChars, ...remoteModels];
  }, [customModels, remoteModels]);

  const activeScene = useMemo(
    () => project.scenes.find((s) => s.id === activeSceneId) ?? project.scenes[0],
    [project.scenes, activeSceneId]
  );

  // Keep selected scene valid
  useEffect(() => {
    if (!activeScene && project.scenes.length > 0) {
      setActiveSceneId(project.scenes[0].id);
    }
  }, [activeScene, project.scenes]);

  // Load TTS voices once if configured & subscribed
  useEffect(() => {
    if (!isSubscribed) return;
    if (!getTtsConfigStatus().valid) return;
    fetchTtsVoices()
      .then((list) => {
        if (list.length > 0) setVoices(list);
      })
      .catch(() => {
        // Keep safe fallback voice labels in UI
      });
  }, [isSubscribed]);

  // Hydrate custom background HTMLImageElement for active scene
  useEffect(() => {
    if (!activeScene?.customBgDataUrl) return;
    if (customBgImages[activeScene.id]) return;
    loadImageElement(activeScene.customBgDataUrl)
      .then((img) => {
        setCustomBgImages((prev) => ({ ...prev, [activeScene.id]: img }));
      })
      .catch(() => {});
  }, [activeScene?.id, activeScene?.customBgDataUrl, customBgImages]);

  // Clean up object URLs & active audio on unmount
  useEffect(() => {
    return () => {
      stopPreview();
      if (exportUrl) URL.revokeObjectURL(exportUrl);
      exportAbortRef.current?.abort();
    };
  }, []);

  const flashToast = (msg: string) => {
    setSaveToast(msg);
    window.setTimeout(() => setSaveToast((cur) => (cur === msg ? null : cur)), 2400);
  };

  const updateActiveScene = (updater: (scene: StoryScene) => StoryScene) => {
    if (!activeScene) return;
    setProject((prev) => ({
      ...prev,
      updatedAtMs: Date.now(),
      scenes: prev.scenes.map((sc) => (sc.id === activeScene.id ? updater(sc) : sc)),
    }));
  };

  /** If the current project is already stored in local savedStories, persist changes right away so deleted scenes stay deleted on refresh. */
  const syncSavedStoryIfPresent = (nextProject: StoryProject) => {
    setSavedStories((prev) => {
      if (!prev.some((s) => s.id === nextProject.id)) return prev;
      const updated = prev.map((s) => (s.id === nextProject.id ? nextProject : s));
      saveLocalStories(updated);
      return updated;
    });
  };

  const handleSaveDraft = () => {
    const nextProject: StoryProject = { ...project, updatedAtMs: Date.now() };
    const others = savedStories.filter((s) => s.id !== nextProject.id);
    const updated = [nextProject, ...others].slice(0, 12);
    setProject(nextProject);
    setSavedStories(updated);
    saveLocalStories(updated);
    flashToast('कहानी ड्राफ्ट सेव हो गई');
  };

  const handleOpenSavedStory = (story: StoryProject) => {
    stopPreview();
    setProject(story);
    setActiveSceneId(story.scenes[0]?.id ?? '');
    setSelectedObjectId(null);
    setSelectedExtraActorId(null);
    setSelectedActor('lead');
    setTimelineTarget({ type: 'actor', id: 'lead' });
    setTimelineScrubTime(0);
    setConfirmDeleteStoryId(null);
    setShowSavedDrawer(false);
    flashToast(`"${story.title}" खुल गई`);
  };

  const handleDeleteSavedStory = (storyId: string) => {
    const updated = deleteLocalStory(storyId);
    setSavedStories(updated);
    setConfirmDeleteStoryId(null);
    if (project.id === storyId) {
      stopPreview();
      lineBuffersRef.current.clear();
      setLineAudioReadyIds(new Set());
      if (updated.length > 0 && updated[0].scenes?.length > 0) {
        setProject(updated[0]);
        setActiveSceneId(updated[0].scenes[0].id);
      } else {
        const blank = createBlankStoryProject({ durationSec: 15 });
        setProject(blank);
        setActiveSceneId(blank.scenes[0].id);
      }
      setSelectedObjectId(null);
      setSelectedExtraActorId(null);
      setSelectedActor('lead');
      setTimelineTarget({ type: 'actor', id: 'lead' });
      setTimelineScrubTime(0);
    }
    flashToast('सेव की हुई कहानी डिलीट हो गई');
  };

  const handleCreateFromScratch = () => {
    stopPreview();
    lineBuffersRef.current.clear();
    setLineAudioReadyIds(new Set());
    setCustomBgImages({});
    const blank = createBlankStoryProject({
      title: scratchTitle.trim() || 'मेरी नई कहानी',
      aspectRatio: scratchRatio,
      backgroundId: scratchBgId,
      durationSec: scratchDuration,
      partnerEnabled: scratchPartner,
      leadCharacterId: activeScene?.leadCharacterId || 'bablu',
    });
    setProject(blank);
    setActiveSceneId(blank.scenes[0].id);
    setSelectedObjectId(null);
    setSelectedExtraActorId(null);
    setSelectedActor('lead');
    setTimelineTarget({ type: 'actor', id: 'lead' });
    setTimelineScrubTime(0);
    setShowScratchSetup(false);
    setInspectorTab('cast');
    flashToast('स्क्रैच से नई खाली कहानी तैयार है! ✨');
  };

  const handleLoadTemplate = (templateId: string) => {
    const tpl = STORY_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    stopPreview();
    const created = tpl.createProject();
    setProject(created);
    setActiveSceneId(created.scenes[0]?.id ?? '');
    setSelectedObjectId(created.scenes[0]?.objects[0]?.id ?? null);
    setSelectedExtraActorId(null);
    setSelectedActor('lead');
    setTimelineTarget({ type: 'actor', id: 'lead' });
    setTimelineScrubTime(0);
    setShowScratchSetup(false);
    flashToast(`${tpl.hindiLabel} लोड हो गया`);
  };

  const handleAddScene = () => {
    const next = createBlankScene(project.scenes.length + 1, {
      backgroundId: activeScene?.backgroundId || 'cartoon-studio',
      durationSec: 10,
      leadCharacterId: activeScene?.leadCharacterId || 'bablu',
      partnerEnabled: false,
    });
    setProject((prev) => {
      const updatedProject: StoryProject = {
        ...prev,
        updatedAtMs: Date.now(),
        scenes: [...prev.scenes, next],
      };
      syncSavedStoryIfPresent(updatedProject);
      return updatedProject;
    });
    setActiveSceneId(next.id);
    setSelectedObjectId(null);
    setSelectedExtraActorId(null);
    setSelectedActor('lead');
    setTimelineTarget({ type: 'actor', id: 'lead' });
    setTimelineScrubTime(0);
    flashToast(`नया खाली ${next.title} जुड़ गया`);
  };

  const handleDuplicateScene = (sceneId: string) => {
    const target = project.scenes.find((s) => s.id === sceneId);
    if (!target) return;
    const copy: StoryScene = {
      ...target,
      id: `scene_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: `${target.title} (Copy)`,
      objects: target.objects.map((o) => ({
        ...o,
        id: `obj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      })),
      dialogues: target.dialogues.map((d) => ({
        ...d,
        id: `dlg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      })),
      extraActors: (target.extraActors ?? []).map((a) => ({
        ...a,
        placement: { ...a.placement },
      })),
      keyframes: (target.keyframes ?? []).map((k) => ({
        ...k,
        id: `kf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      })),
    };
    setProject((prev) => {
      const updatedProject: StoryProject = {
        ...prev,
        updatedAtMs: Date.now(),
        scenes: [...prev.scenes, copy],
      };
      syncSavedStoryIfPresent(updatedProject);
      return updatedProject;
    });
    setActiveSceneId(copy.id);
  };

  const handleMoveScene = (sceneId: string, dir: -1 | 1) => {
    setProject((prev) => {
      const idx = prev.scenes.findIndex((s) => s.id === sceneId);
      const nextIdx = idx + dir;
      if (idx < 0 || nextIdx < 0 || nextIdx >= prev.scenes.length) return prev;
      const arr = [...prev.scenes];
      const [item] = arr.splice(idx, 1);
      arr.splice(nextIdx, 0, item);
      const updatedProject: StoryProject = { ...prev, updatedAtMs: Date.now(), scenes: arr };
      syncSavedStoryIfPresent(updatedProject);
      return updatedProject;
    });
  };

  const handleDeleteScene = (sceneId: string) => {
    const target = project.scenes.find((s) => s.id === sceneId);
    if (!target) return;
    stopPreview();
    // Release any audio buffers tied to the deleted scene
    if (target.dialogues.length > 0) {
      setLineAudioReadyIds((prev) => {
        const next = new Set(prev);
        for (const d of target.dialogues) {
          lineBuffersRef.current.delete(d.id);
          next.delete(d.id);
        }
        return next;
      });
    }
    setCustomBgImages((prev) => {
      if (!(sceneId in prev)) return prev;
      const copy = { ...prev };
      delete copy[sceneId];
      return copy;
    });

    if (project.scenes.length <= 1) {
      // Allow deleting even the last saved scene by resetting it to a completely clean blank scene
      const fresh = createBlankScene(1, { durationSec: 10 });
      const updatedProject: StoryProject = {
        ...project,
        updatedAtMs: Date.now(),
        scenes: [fresh],
      };
      setProject(updatedProject);
      syncSavedStoryIfPresent(updatedProject);
      setActiveSceneId(fresh.id);
      setSelectedObjectId(null);
      setSelectedExtraActorId(null);
      setSelectedActor('lead');
      setTimelineTarget({ type: 'actor', id: 'lead' });
      setTimelineScrubTime(0);
      flashToast('सीन डिलीट होकर नया खाली सीन तैयार हो गया');
      return;
    }

    const filtered = project.scenes.filter((s) => s.id !== sceneId);
    const updatedProject: StoryProject = {
      ...project,
      updatedAtMs: Date.now(),
      scenes: filtered,
    };
    setProject(updatedProject);
    syncSavedStoryIfPresent(updatedProject);
    if (activeSceneId === sceneId) {
      setActiveSceneId(filtered[0]?.id ?? '');
      setSelectedObjectId(null);
      setSelectedExtraActorId(null);
      setSelectedActor('lead');
      setTimelineTarget({ type: 'actor', id: 'lead' });
      setTimelineScrubTime(0);
    }
    flashToast('सीन डिलीट हो गया और सेव भी अपडेट हुआ');
  };

  const handleAddObject = (type: StageObjectType) => {
    const preset = getStageObjectPreset(type);
    const id = `obj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const offsetCount = (activeScene?.objects.length ?? 0) % 5;
    const x = offsetCount === 0 ? 0 : (offsetCount % 2 === 1 ? -1 : 1) * (0.65 + Math.floor(offsetCount / 2) * 0.65);
    const z = preset.isVehicle ? 0.1 : -0.45 + (offsetCount % 3) * 0.3;

    const placed: StageObjectPlacement = {
      id,
      type,
      x: Number(x.toFixed(2)),
      z: Number(z.toFixed(2)),
      rotationY: preset.recommendedRotY ?? 0,
      scale: preset.defaultScale,
      color: preset.defaultColor,
      driving: false,
    };

    updateActiveScene((sc) => ({
      ...sc,
      objects: [...sc.objects, placed],
    }));
    setSelectedObjectId(id);
    flashToast(`${preset.hindiLabel} स्टेज पर आ गया — Drag करके कहीं भी रखें`);
  };

  const handleUpdateObject = (id: string, patch: Partial<StageObjectPlacement>) => {
    const t = snapTimeSec(timelineScrubTime);
    updateActiveScene((sc) => {
      const nextObjects = sc.objects.map((o) => (o.id === id ? { ...o, ...patch } : o));
      const updated = nextObjects.find((o) => o.id === id);
      const hasKfs = getTargetKeyframes(sc.keyframes, 'object', id).length > 0;
      return {
        ...sc,
        objects: nextObjects,
        keyframes:
          hasKfs && updated
            ? upsertStoryKeyframe(sc.keyframes, {
                targetType: 'object',
                targetId: id,
                timeSec: t,
                easing: 'easeInOut',
                x: updated.x,
                z: updated.z,
                rotY: updated.rotationY,
                scale: updated.scale,
                driving: Boolean(updated.driving),
              })
            : sc.keyframes,
      };
    });
  };

  const handleDeleteObject = (id: string) => {
    updateActiveScene((sc) => ({
      ...sc,
      objects: sc.objects.filter((o) => o.id !== id),
      keyframes: clearTargetKeyframes(sc.keyframes, 'object', id),
      leadPlacement:
        sc.leadPlacement.mountedObjectId === id
          ? { ...sc.leadPlacement, mountedObjectId: null, isDriving: false }
          : sc.leadPlacement,
      partnerPlacement:
        sc.partnerPlacement.mountedObjectId === id
          ? { ...sc.partnerPlacement, mountedObjectId: null, isDriving: false }
          : sc.partnerPlacement,
    }));
    if (selectedObjectId === id) setSelectedObjectId(null);
  };

  const handleUpdateCharacterPlacement = (
    role: 'lead' | 'partner',
    patch: Partial<CharacterStagePlacement>
  ) => {
    const t = snapTimeSec(timelineScrubTime);
    updateActiveScene((sc) => {
      const nextPlacement =
        role === 'lead'
          ? { ...sc.leadPlacement, ...patch }
          : { ...sc.partnerPlacement, ...patch };
      const hasKfs = getTargetKeyframes(sc.keyframes, 'actor', role).length > 0;
      const nextKfs = hasKfs
        ? upsertStoryKeyframe(sc.keyframes, {
            targetType: 'actor',
            targetId: role,
            timeSec: t,
            easing: 'easeInOut',
            x: nextPlacement.x,
            y: nextPlacement.y ?? 0,
            z: nextPlacement.z,
            rotY: nextPlacement.rotY,
            scale: nextPlacement.scale ?? 1,
            action: role === 'lead' ? sc.leadAction : sc.partnerAction,
            reaction: role === 'lead' ? sc.leadReaction : sc.partnerReaction,
          })
        : sc.keyframes;
      return role === 'lead'
        ? { ...sc, leadPlacement: nextPlacement, keyframes: nextKfs }
        : { ...sc, partnerPlacement: nextPlacement, keyframes: nextKfs };
    });
  };

  const handleResetCharacterPlacement = (role: 'lead' | 'partner') => {
    updateActiveScene((sc) => {
      const target = role === 'lead' ? sc.leadPlacement : sc.partnerPlacement;
      const isMounted = Boolean(
        target.mountedObjectId && sc.objects.some((o) => o.id === target.mountedObjectId)
      );
      if (isMounted) {
        const next: CharacterStagePlacement = {
          ...target,
          offsetX: 0,
          offsetY: 0,
          offsetZ: 0,
          scale: 1,
        };
        return role === 'lead' ? { ...sc, leadPlacement: next } : { ...sc, partnerPlacement: next };
      }
      const next: CharacterStagePlacement = {
        ...target,
        x: role === 'lead' ? (sc.partnerEnabled ? -0.68 : 0) : 0.68,
        y: 0,
        z: 0,
        rotY: role === 'lead' ? (sc.partnerEnabled ? 0.24 : 0) : -0.24,
        scale: 1,
        offsetX: 0,
        offsetY: 0,
        offsetZ: 0,
      };
      return role === 'lead' ? { ...sc, leadPlacement: next } : { ...sc, partnerPlacement: next };
    });
    flashToast('पोज़िशन रीसेट हो गई');
  };

  const handleMountCharacter = (role: 'lead' | 'partner', objId: string | null) => {
    const obj = activeScene?.objects.find((o) => o.id === objId);
    const preset = obj ? getStageObjectPreset(obj.type) : null;
    updateActiveScene((sc) => {
      if (role === 'lead') {
        return {
          ...sc,
          leadAction: preset ? preset.seatAction : 'stand',
          leadPlacement: {
            ...sc.leadPlacement,
            mountedObjectId: objId,
            isDriving: Boolean(preset?.isVehicle),
            offsetX: 0,
            offsetY: 0,
            offsetZ: 0,
            scale: 1,
          },
          objects: obj && preset?.isVehicle
            ? sc.objects.map((o) => (o.id === obj.id ? { ...o, driving: true } : o))
            : sc.objects,
        };
      }
      return {
        ...sc,
        partnerAction: preset ? preset.seatAction : 'stand',
        partnerPlacement: {
          ...sc.partnerPlacement,
          mountedObjectId: objId,
          isDriving: Boolean(preset?.isVehicle),
          offsetX: 0,
          offsetY: 0,
          offsetZ: 0,
          scale: 1,
        },
        objects: obj && preset?.isVehicle
          ? sc.objects.map((o) => (o.id === obj.id ? { ...o, driving: true } : o))
          : sc.objects,
      };
    });
    if (preset) {
      setSelectedObjectId(null);
      setSelectedActor(role);
      flashToast(
        preset.isVehicle
          ? `मॉडल ${preset.hindiLabel} में बैठकर चलाने लगा! नीचे स्लाइडर से फिटिंग एडजस्ट करें।`
          : `मॉडल ${preset.hindiLabel} पर फिट हो गया! नीचे स्लाइडर से फिटिंग एडजस्ट करें।`
      );
    }
  };

  const handleUploadCustomBackground = async (file: File) => {
    if (!activeScene) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('कृपया PNG, JPG या WEBP इमेज चुनें।');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      try {
        const img = await loadImageElement(dataUrl);
        setCustomBgImages((prev) => ({ ...prev, [activeScene.id]: img }));
        updateActiveScene((sc) => ({
          ...sc,
          customBgDataUrl: dataUrl,
          customBgName: file.name,
        }));
        flashToast('कस्टम बैकग्राउंड लग गया!');
      } catch {
        setErrorMsg('बैकग्राउंड इमेज लोड नहीं हो सकी।');
      }
    };
    reader.readAsDataURL(file);
  };

  const markLineBufferReady = (lineId: string, buffer: AudioBuffer, label: string) => {
    lineBuffersRef.current.set(lineId, buffer);
    setLineAudioReadyIds((prev) => {
      const next = new Set(prev);
      next.add(lineId);
      return next;
    });
    updateActiveScene((sc) => ({
      ...sc,
      dialogues: sc.dialogues.map((d) =>
        d.id === lineId ? { ...d, audioLabel: label, durationSec: Number(buffer.duration.toFixed(2)) } : d
      ),
    }));
  };

  const handleGenerateLineTts = async (line: StoryDialogueLine) => {
    if (!isSubscribed) {
      onOpenPlans();
      return;
    }
    if (!line.text.trim()) {
      setErrorMsg('कृपया पहले डायलॉग टेक्स्ट लिखें।');
      return;
    }
    setErrorMsg(null);
    setBusyLineId(line.id);
    try {
      const blob = await synthesizeTtsSpeech({
        text: line.text.trim(),
        voice: line.voiceId || 'hi-IN-MadhurNeural',
        rate: 0,
        pitch: 0,
        volume: 0,
      });
      const buf = await decodeBlobToAudioBuffer(blob);
      markLineBufferReady(line.id, buf, 'AI TTS');
      flashToast('AI आवाज़ तैयार हो गई!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'TTS आवाज़ नहीं बन पाई।');
    } finally {
      setBusyLineId(null);
    }
  };

  const handleStartLineRecord = async (lineId: string) => {
    setErrorMsg(null);
    if (recordingLineId === lineId) {
      mediaRecorderRef.current?.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = pickSupportedAudioMimeType();
      const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecordingLineId(null);
        const blob = new Blob(chunks, { type: mimeType || 'audio/webm' });
        try {
          const buf = await decodeBlobToAudioBuffer(blob);
          markLineBufferReady(lineId, buf, 'Recorded');
          flashToast('रिकॉर्डिंग सेव हो गई!');
        } catch {
          setErrorMsg('रिकॉर्डिंग ऑडियो पढ़ नहीं पाया।');
        }
      };
      mediaRecorderRef.current = rec;
      setRecordingLineId(lineId);
      rec.start();
    } catch {
      setErrorMsg('माइक्रोफोन की अनुमति नहीं मिली। कृपया ब्राउज़र सेटिंग चेक करें।');
    }
  };

  const handleUploadLineAudio = async (lineId: string, file: File) => {
    setErrorMsg(null);
    try {
      const buf = await decodeBlobToAudioBuffer(file);
      markLineBufferReady(lineId, buf, file.name.slice(0, 18));
      flashToast('ऑडियो अपलोड हो गया!');
    } catch {
      setErrorMsg('यह ऑडियो फाइल सपोर्ट नहीं होती। कृपया MP3/WAV/M4A चुनें।');
    }
  };

  const stopPreview = () => {
    if (previewTimerRef.current) {
      window.clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setIsPlayingPreview(false);
    setPreviewPlayingFull(false);
  };

  const playSceneAudio = async (sc: StoryScene, fullStory = false) => {
    stopPreview();
    setErrorMsg(null);
    const orderedScenes = fullStory ? project.scenes : [sc];

    const playableLines: Array<{ scene: StoryScene; line: StoryDialogueLine; buf: AudioBuffer }> = [];
    for (const s of orderedScenes) {
      for (const l of s.dialogues) {
        const buf = lineBuffersRef.current.get(l.id);
        if (buf) playableLines.push({ scene: s, line: l, buf });
      }
    }

    if (playableLines.length === 0) {
      // Visual live keyframe animation preview even without audio generated yet
      playStartWallRef.current = performance.now();
      setIsPlayingPreview(true);
      setPreviewPlayingFull(fullStory);
      if (fullStory && project.scenes.length > 1) {
        let idx = 0;
        const step = () => {
          const curScene = project.scenes[idx];
          setActiveSceneId(curScene.id);
          playStartWallRef.current = performance.now();
          const durMs = Math.round(getStorySceneDurationSec(curScene) * 1000);
          idx++;
          if (idx < project.scenes.length) {
            previewTimerRef.current = window.setTimeout(step, durMs);
          } else {
            previewTimerRef.current = window.setTimeout(() => stopPreview(), durMs);
          }
        };
        step();
      } else {
        const durMs = Math.round(getStorySceneDurationSec(sc) * 1000);
        previewTimerRef.current = window.setTimeout(() => stopPreview(), durMs);
      }
      flashToast('लाइव 3D की-फ्रेम प्रीव्यू चल रहा है');
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    audioCtxRef.current = ctx;

    let cursor = 0.05;
    const allSubs: SubtitleSegment[] = [];
    const timeline: VisemeFrame[] = [];

    for (const item of playableLines) {
      const start = cursor;
      const src = ctx.createBufferSource();
      src.buffer = item.buf;
      src.connect(ctx.destination);
      src.start(ctx.currentTime + start);

      const lineVisemes = analyzeAudioBufferToVisemeTimeline(item.buf, undefined, 30);
      for (const vf of lineVisemes) {
        timeline.push({ ...vf, timeSec: vf.timeSec + start });
      }
      if (item.line.text.trim()) {
        allSubs.push({
          id: item.line.id,
          startSec: start,
          endSec: start + item.buf.duration,
          text: item.line.text.trim(),
        });
      }
      cursor += item.buf.duration + 0.25;
    }

    setPreviewVisemes(timeline);
    setPreviewSubs(allSubs);
    playStartWallRef.current = performance.now();
    setIsPlayingPreview(true);
    setPreviewPlayingFull(fullStory);

    previewTimerRef.current = window.setTimeout(() => {
      stopPreview();
    }, Math.ceil((cursor + 0.2) * 1000));
  };

  const handleExportStory = async () => {
    if (!hasEnoughStoryCredits) {
      setErrorMsg(
        `आपके पास पर्याप्त क्रेडिट नहीं हैं (${wallet?.availableCredits ?? 0}/${videoCreditCost} cr)। आगे एक्सपोर्ट करने के लिए प्लान या क्रेडिट खरीदें।`
      );
      onOpenPlans();
      return;
    }
    setErrorMsg(null);
    stopPreview();
    setIsExporting(true);
    setExportPct(2);
    setExportStage('Reserving export credits…');
    if (exportUrl) {
      URL.revokeObjectURL(exportUrl);
      setExportUrl(null);
    }

    let reservedJobId: string | null = null;
    const abortCtrl = new AbortController();
    exportAbortRef.current = abortCtrl;

    try {
      const reservation = await reserveCredits(
        'video_generation',
        buildIdempotencyKey('story_export'),
        { title: project.title, scenes: project.scenes.length }
      );
      reservedJobId = reservation.job.jobId;
      onWalletUpdated(reservation.wallet);

      const sceneInputs = await Promise.all(
        project.scenes.map(async (sc) => {
          const lineAudios = sc.dialogues
            .map((l) => {
              const buf = lineBuffersRef.current.get(l.id);
              if (!buf) return null;
              return {
                lineId: l.id,
                speaker: l.speaker,
                speakerId: resolveDialogueSpeakerId(l),
                buffer: buf,
                text: l.text,
                reaction: l.reaction,
                action: l.action,
              };
            })
            .filter((x): x is NonNullable<typeof x> => Boolean(x));

          let bgImg: HTMLImageElement | null = customBgImages[sc.id] ?? null;
          if (!bgImg && sc.customBgDataUrl) {
            bgImg = await loadImageElement(sc.customBgDataUrl).catch(() => null);
          }

          return { scene: sc, lineAudios, customBgImage: bgImg };
        })
      );

      const result = await exportFullStoryVideo({
        project,
        sceneInputs,
        autoCameraMovement,
        cameraBehaviorMode,
        lightingMood,
        sceneAmbienceEnabled,
        signal: abortCtrl.signal,
        onProgress: (pct, stage) => {
          setExportPct(pct);
          setExportStage(stage);
        },
      });

      const committed = await commitCredits(reservedJobId);
      reservedJobId = null;
      onWalletUpdated(committed.wallet);

      const url = URL.createObjectURL(result.blob);
      setExportUrl(url);
      setExportExt(result.extension);
      flashToast('पूरी कहानी वीडियो तैयार है! नीचे से डाउनलोड करें।');
    } catch (err) {
      if (reservedJobId) {
        await releaseCredits(reservedJobId, 'Story export cancelled or failed')
          .then((res) => onWalletUpdated(res.wallet))
          .catch(() => {});
      }
      setErrorMsg(err instanceof Error ? err.message : 'Story export failed.');
    } finally {
      setIsExporting(false);
      exportAbortRef.current = null;
    }
  };

  if (!activeScene) return null;

  const leadChar = applyAppearanceOverride(
    getCharacterById(activeScene.leadCharacterId),
    activeScene.leadRealOutfitId && activeScene.leadRealOutfitId !== 'default'
      ? { realOutfitId: activeScene.leadRealOutfitId }
      : null
  );
  const bgPreset = getBackgroundById(activeScene.backgroundId);
  const activeCustomBg: CustomBackgroundConfig | null =
    activeScene.customBgDataUrl && customBgImages[activeScene.id]
      ? {
          url: activeScene.customBgDataUrl,
          name: activeScene.customBgName || 'Custom Background',
          image: customBgImages[activeScene.id],
          fit: 'cover',
          blurPx: 0,
          dimOpacity: 0,
        }
      : null;

  const duetConfig: DuetConfig = {
    enabled: activeScene.partnerEnabled,
    partnerCharacterId: activeScene.partnerCharacterId,
    partnerReaction: activeScene.partnerReaction,
    partnerAction: activeScene.partnerAction,
    partnerProp: activeScene.partnerProp,
    speakerMode: 'auto-alternate',
    turnIntervalSec: 3.0,
  };

  const selectedObj = activeScene.objects.find((o) => o.id === selectedObjectId) ?? null;

  // Keep timeline playhead smoothly advancing while live preview plays
  useEffect(() => {
    if (!isPlayingPreview) return;
    let raf = 0;
    const dur = getStorySceneDurationSec(activeScene);
    const tick = () => {
      const elapsed = Math.max(0, (performance.now() - playStartWallRef.current) / 1000);
      setTimelineScrubTime(snapTimeSec(Math.min(dur, elapsed)));
      // Track active speaker during audio preview so extra actors lip-sync too!
      let cur = 0.05;
      let spk: string | null = null;
      for (const l of activeScene.dialogues) {
        const buf = lineBuffersRef.current.get(l.id);
        if (!buf) continue;
        if (elapsed >= cur && elapsed <= cur + buf.duration) {
          spk = resolveDialogueSpeakerId(l);
          break;
        }
        cur += buf.duration + 0.25;
      }
      setActivePreviewSpeakerId(spk);
      if (elapsed < dur) raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(raf);
      setActivePreviewSpeakerId(null);
    };
  }, [isPlayingPreview, activeScene]);

  // Reset timeline playhead when switching scenes
  useEffect(() => {
    setTimelineScrubTime(0);
    setSelectedExtraActorId(null);
  }, [activeSceneId]);

  const handleAddExtraActor = () => {
    const existing = activeScene.extraActors ?? [];
    if (existing.length >= MAX_EXTRA_STORY_ACTORS) {
      flashToast(`एक सीन में अधिकतम ${MAX_EXTRA_STORY_ACTORS + 2} कैरेक्टर रख सकते हैं`);
      return;
    }
    const presets = ['motu-mendhak', 'bakra-bhai', 'gilhari-rani', 'batakh-babu', 'pahalwan-gorilla', 'chintu-kid'];
    const usedIds = new Set([
      activeScene.leadCharacterId,
      activeScene.partnerCharacterId,
      ...existing.map((a) => a.characterId),
    ]);
    const pick = presets.find((id) => !usedIds.has(id)) ?? allCharacters[existing.length % allCharacters.length]?.id ?? 'veer-hero';
    const xOffsets = [-1.6, 1.6, -2.3, 2.3];
    const zOffsets = [-0.5, -0.5, -0.9, -0.9];
    const idx = existing.length;
    const newActor: StoryExtraActor = {
      id: `actor-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      label: `Model ${idx + 3}`,
      characterId: pick,
      realOutfitId: 'default',
      prop: 'none',
      action: 'stand',
      reaction: 'funny',
      placement: {
        x: xOffsets[idx] ?? 0,
        y: 0,
        z: zOffsets[idx] ?? -0.5,
        rotY: idx % 2 === 0 ? 0.25 : -0.25,
        scale: 0.95,
      },
    };
    updateActiveScene((s) => ({ ...s, extraActors: [...(s.extraActors ?? []), newActor] }));
    setSelectedActor(null);
    setSelectedObjectId(null);
    setSelectedExtraActorId(newActor.id);
    setTimelineTarget({ type: 'actor', id: newActor.id });
    flashToast(`${newActor.label} सीन में जुड़ गया!`);
  };

  const handleUpdateExtraActor = (id: string, patch: Partial<StoryExtraActor>) => {
    const t = snapTimeSec(timelineScrubTime);
    updateActiveScene((s) => {
      const nextExtras = (s.extraActors ?? []).map((a) => (a.id === id ? { ...a, ...patch } : a));
      const updated = nextExtras.find((a) => a.id === id);
      const hasKfs = getTargetKeyframes(s.keyframes, 'actor', id).length > 0;
      const shouldSyncKf = Boolean(
        hasKfs && updated && (patch.placement || patch.action || patch.reaction)
      );
      return {
        ...s,
        extraActors: nextExtras,
        keyframes:
          shouldSyncKf && updated
            ? upsertStoryKeyframe(s.keyframes, {
                targetType: 'actor',
                targetId: id,
                timeSec: t,
                easing: 'easeInOut',
                x: updated.placement.x,
                y: updated.placement.y ?? 0,
                z: updated.placement.z,
                rotY: updated.placement.rotY,
                scale: updated.placement.scale ?? 1,
                action: updated.action,
                reaction: updated.reaction,
              })
            : s.keyframes,
      };
    });
  };

  const handleResetExtraActorPlacement = (id: string) => {
    const list = activeScene.extraActors ?? [];
    const idx = list.findIndex((a) => a.id === id);
    if (idx < 0) return;
    const xOffsets = [-1.6, 1.6, -2.3, 2.3];
    const zOffsets = [-0.5, -0.5, -0.9, -0.9];
    handleUpdateExtraActor(id, {
      placement: {
        x: xOffsets[idx] ?? 0,
        y: 0,
        z: zOffsets[idx] ?? -0.5,
        rotY: idx % 2 === 0 ? 0.25 : -0.25,
        scale: 0.95,
      },
    });
    flashToast('पोज़िशन रीसेट हो गई');
  };

  const handleRemoveExtraActor = (id: string) => {
    updateActiveScene((s) => ({
      ...s,
      extraActors: (s.extraActors ?? []).filter((a) => a.id !== id),
      keyframes: (s.keyframes ?? []).filter((k) => !(k.targetType === 'actor' && k.targetId === id)),
    }));
    if (selectedExtraActorId === id) {
      setSelectedExtraActorId(null);
      setSelectedActor('lead');
      setTimelineTarget({ type: 'actor', id: 'lead' });
    }
  };

  const handleAddKeyframeAtPlayhead = (overrideTarget?: {
    type: StoryKeyframeTargetType;
    id: string;
  }) => {
    const tgt = overrideTarget ?? timelineTarget;
    const t = snapTimeSec(timelineScrubTime);
    updateActiveScene((s) => {
      if (tgt.type === 'camera') {
        return {
          ...s,
          keyframes: upsertStoryKeyframe(s.keyframes, {
            targetType: 'camera',
            targetId: 'camera',
            timeSec: t,
            easing: 'hold',
            cameraShot: s.cameraShot,
          }),
        };
      }
      if (tgt.type === 'object') {
        const obj = s.objects.find((o) => o.id === tgt.id);
        if (!obj) return s;
        return {
          ...s,
          keyframes: upsertStoryKeyframe(s.keyframes, {
            targetType: 'object',
            targetId: obj.id,
            timeSec: t,
            easing: 'easeInOut',
            x: obj.x,
            z: obj.z,
            rotY: obj.rotationY,
            scale: obj.scale,
            driving: Boolean(obj.driving),
          }),
        };
      }
      if (tgt.id === 'lead') {
        return {
          ...s,
          keyframes: upsertStoryKeyframe(s.keyframes, {
            targetType: 'actor',
            targetId: 'lead',
            timeSec: t,
            easing: 'easeInOut',
            x: s.leadPlacement.x,
            y: s.leadPlacement.y ?? 0,
            z: s.leadPlacement.z,
            rotY: s.leadPlacement.rotY,
            scale: s.leadPlacement.scale ?? 1,
            action: s.leadAction,
            reaction: s.leadReaction,
          }),
        };
      }
      if (timelineTarget.id === 'partner') {
        return {
          ...s,
          keyframes: upsertStoryKeyframe(s.keyframes, {
            targetType: 'actor',
            targetId: 'partner',
            timeSec: t,
            easing: 'easeInOut',
            x: s.partnerPlacement.x,
            y: s.partnerPlacement.y ?? 0,
            z: s.partnerPlacement.z,
            rotY: s.partnerPlacement.rotY,
            scale: s.partnerPlacement.scale ?? 1,
            action: s.partnerAction,
            reaction: s.partnerReaction,
          }),
        };
      }
      const extra = (s.extraActors ?? []).find((a) => a.id === timelineTarget.id);
      if (!extra) return s;
      return {
        ...s,
        keyframes: upsertStoryKeyframe(s.keyframes, {
          targetType: 'actor',
          targetId: extra.id,
          timeSec: t,
          easing: 'easeInOut',
          x: extra.placement.x,
          y: extra.placement.y ?? 0,
          z: extra.placement.z,
          rotY: extra.placement.rotY,
          scale: extra.placement.scale ?? 1,
          action: extra.action,
          reaction: extra.reaction,
        }),
      };
    });
    flashToast(`Keyframe @ ${t.toFixed(1)}s सेव हो गया ◆`);
  };

  const handleApplyMotionPreset = (preset: StoryMotionPresetId) => {
    const dur = getStorySceneDurationSec(activeScene);
    updateActiveScene((s) => {
      let baseX = 0;
      let baseY = 0;
      let baseZ = 0;
      let baseScale = 1;
      let baseReaction: ReactionType = s.leadReaction;
      if (timelineTarget.type === 'object') {
        const obj = s.objects.find((o) => o.id === timelineTarget.id);
        if (obj) {
          baseX = obj.x;
          baseZ = obj.z;
          baseScale = obj.scale;
        }
      } else if (timelineTarget.id === 'lead') {
        baseX = s.leadPlacement.x;
        baseY = s.leadPlacement.y ?? 0;
        baseZ = s.leadPlacement.z;
        baseScale = s.leadPlacement.scale ?? 1;
        baseReaction = s.leadReaction;
      } else if (timelineTarget.id === 'partner') {
        baseX = s.partnerPlacement.x;
        baseY = s.partnerPlacement.y ?? 0;
        baseZ = s.partnerPlacement.z;
        baseScale = s.partnerPlacement.scale ?? 1;
        baseReaction = s.partnerReaction;
      } else {
        const extra = (s.extraActors ?? []).find((a) => a.id === timelineTarget.id);
        if (extra) {
          baseX = extra.placement.x;
          baseY = extra.placement.y ?? 0;
          baseZ = extra.placement.z;
          baseScale = extra.placement.scale ?? 1;
          baseReaction = extra.reaction;
        }
      }
      return {
        ...s,
        keyframes: applyMotionPresetKeyframes(s.keyframes, preset, timelineTarget.id, {
          durationSec: dur,
          baseX,
          baseY,
          baseZ,
          baseScale,
          baseReaction,
        }),
      };
    });
    setTimelineScrubTime(0);
    flashToast('एनिमेशन जुड़ गया! Play दबाकर देखें ✨');
  };
  const filteredObjectPresets =
    objectCategory === 'all'
      ? STAGE_OBJECT_PRESETS
      : STAGE_OBJECT_PRESETS.filter((p) => p.category === objectCategory);
  const seatableObjects = activeScene.objects.filter((o) => getStageObjectPreset(o.type).isSeatable);

  return (
    <div className="mx-auto w-full max-w-[1380px] space-y-5 px-3 py-4 sm:px-6 sm:py-6">
      {/* Top Bar: Title + Ratio + Save + Play Full + Export */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between dark:border-slate-800/80 dark:bg-[#131B31]">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-[#7C3AED]">
            <Film className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <input
              type="text"
              value={project.title}
              onChange={(e) => setProject((p) => ({ ...p, title: e.target.value, updatedAtMs: Date.now() }))}
              placeholder="कहानी का नाम लिखें…"
              className="w-full max-w-sm rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-bold text-slate-900 focus:border-[#FF4D3D] focus:bg-white focus:outline-none dark:border-slate-800/80 dark:bg-[#0E1528] dark:text-white"
            />
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {project.scenes.length} Scenes · {activeScene.objects.length} Objects · Vehicles &amp; Drag-and-Drop
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Aspect Ratio"
            value={project.aspectRatio}
            onChange={(e) => setProject((p) => ({ ...p, aspectRatio: e.target.value as AspectRatio }))}
            className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100"
          >
            <option value="9:16">9:16 Reels/Shorts</option>
            <option value="16:9">16:9 YouTube</option>
            <option value="1:1">1:1 Square</option>
          </select>

          <select
            aria-label="Export Quality"
            value={project.quality}
            onChange={(e) => setProject((p) => ({ ...p, quality: e.target.value as ExportQuality }))}
            className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100"
          >
            <option value="720p">720p HD</option>
            <option value="1080p">1080p Full HD</option>
          </select>

          <button
            type="button"
            onClick={handleSaveDraft}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#18223D]"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Save</span>
          </button>

          <button
            type="button"
            onClick={() => (isPlayingPreview ? stopPreview() : void playSceneAudio(activeScene, true))}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
          >
            {isPlayingPreview && previewPlayingFull ? (
              <>
                <Pause className="h-3.5 w-3.5" />
                <span>Stop</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                <span>Play Story</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isExporting}
            onClick={() => void handleExportStory()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#FF4D3D] px-4 text-xs font-bold text-white shadow-sm hover:bg-[#e84233] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {isExporting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{exportPct}%</span>
              </>
            ) : !hasEnoughStoryCredits ? (
              <>
                <Lock className="h-3.5 w-3.5" />
                <span>Buy Credits</span>
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5" />
                <span>Export Video ({videoCreditCost} cr)</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Start From Scratch, Saved Stories & Ready Templates */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => {
              setShowScratchSetup((v) => !v);
              setShowSavedDrawer(false);
            }}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#7C3AED] px-3.5 py-1.5 font-bold text-white shadow-sm transition hover:bg-[#6D28D9] whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Blank Story · स्क्रैच से बनाएँ</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowSavedDrawer((v) => !v);
              setShowScratchSetup(false);
            }}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-bold text-slate-800 transition hover:border-sky-500 hover:text-sky-700 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-[#131B31] dark:text-slate-100"
          >
            <FolderOpen className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
            <span>Saved Stories ({savedStories.length})</span>
          </button>

          <span className="font-semibold text-slate-500 dark:text-slate-400">टेम्पलेट्स:</span>
          {STORY_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => handleLoadTemplate(tpl.id)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 transition-colors hover:border-[#FF4D3D] hover:text-[#FF4D3D] whitespace-nowrap shrink-0 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200"
            >
              {tpl.hindiLabel}
            </button>
          ))}
          {saveToast && <span className="ml-auto font-semibold text-emerald-700 dark:text-emerald-300">{saveToast}</span>}
        </div>

        {/* Inline Start From Scratch Setup Panel */}
        {showScratchSetup && (
          <div className="space-y-3 rounded-2xl border border-violet-300 bg-violet-50/70 p-3.5 shadow-sm dark:border-violet-500/40 dark:bg-violet-500/10">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  स्क्रैच से नई वीडियो कहानी शुरू करें · Start From Scratch
                </h3>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  बिल्कुल खाली सीन मिलेगा — अपना बैकग्राउंड, कैरेक्टर, डायलॉग, ऑब्जेक्ट और टाइमलाइन खुद बनाएँ।
                </p>
              </div>
              <button
                type="button"
                aria-label="Close blank story panel"
                onClick={() => setShowScratchSetup(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-white/70 dark:text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              <label className="space-y-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                <span>Story Title</span>
                <input
                  type="text"
                  value={scratchTitle}
                  onChange={(e) => setScratchTitle(e.target.value)}
                  placeholder="मेरी नई कहानी"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-[#0E1528]"
                />
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                <span>Video Size</span>
                <select
                  value={scratchRatio}
                  onChange={(e) => setScratchRatio(e.target.value as AspectRatio)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-[#0E1528]"
                >
                  <option value="9:16">9:16 Reels / Shorts</option>
                  <option value="16:9">16:9 YouTube</option>
                  <option value="1:1">1:1 Square</option>
                </select>
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                <span>Starter Background</span>
                <select
                  value={scratchBgId}
                  onChange={(e) => setScratchBgId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-[#0E1528]"
                >
                  {BACKGROUND_PRESETS.slice(0, 12).map((bg) => (
                    <option key={bg.id} value={bg.id}>{bg.name}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                <span>Timeline Length</span>
                <select
                  value={scratchDuration}
                  onChange={(e) => setScratchDuration(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-[#0E1528]"
                >
                  {[6, 10, 15, 20, 30, 45, 60, 90, 120].map((sec) => (
                    <option key={sec} value={sec}>{sec} sec</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                <span>Characters</span>
                <select
                  value={scratchPartner ? 'duo' : 'solo'}
                  onChange={(e) => setScratchPartner(e.target.value === 'duo')}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-[#0E1528]"
                >
                  <option value="solo">1 Character (Solo)</option>
                  <option value="duo">2 Characters (Duet)</option>
                </select>
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowScratchSetup(false)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-[#131B31] dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCreateFromScratch}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF4D3D] px-4 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-[#e53f30]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Start Building · शुरू करें
              </button>
            </div>
          </div>
        )}

        {/* Saved Stories Drawer — open OR permanently delete any saved story */}
        {showSavedDrawer && (
          <div className="space-y-2.5 rounded-2xl border border-sky-200 bg-sky-50/70 p-3.5 shadow-sm dark:border-sky-500/30 dark:bg-sky-500/10">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                सेव की हुई कहानियाँ · Saved Stories ({savedStories.length})
              </h3>
              <button
                type="button"
                aria-label="Close saved stories"
                onClick={() => {
                  setShowSavedDrawer(false);
                  setConfirmDeleteStoryId(null);
                }}
                className="rounded-lg p-1 text-slate-500 hover:bg-white/70 dark:text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {savedStories.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                अभी कोई कहानी सेव नहीं है। ऊपर <strong>Save</strong> बटन दबाने पर कहानियाँ यहाँ दिखेंगी।
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {savedStories.map((st) => {
                  const isCurrent = st.id === project.id;
                  const confirming = confirmDeleteStoryId === st.id;
                  return (
                    <div
                      key={st.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border bg-white p-2.5 dark:bg-[#131B31] ${
                        isCurrent ? 'border-[#FF4D3D]' : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenSavedStory(st)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                          {st.title || 'Untitled Story'}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">
                          {st.scenes.length} Scenes · {st.aspectRatio}
                        </p>
                      </button>
                      {confirming ? (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteSavedStory(st.id)}
                            className="rounded-md bg-red-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-red-700"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteStoryId(null)}
                            className="rounded-md border border-slate-300 px-1.5 py-1 text-[10px] font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Delete saved story ${st.title}`}
                          onClick={() => setConfirmDeleteStoryId(st.id)}
                          className="shrink-0 rounded-lg border border-red-200 bg-red-50 p-1.5 text-red-600 hover:bg-red-100 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
          {errorMsg}
        </div>
      )}

      {isExporting && (
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800/80 dark:bg-[#131B31]">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-100">
            <span>{exportStage}</span>
            <span className="tabular-nums">{exportPct}%</span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#18223D]">
            <div
              className="h-full rounded-full bg-[#FF4D3D] transition-all duration-300"
              style={{ width: `${exportPct}%` }}
            />
          </div>
        </div>
      )}

      {exportUrl && (
        <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center dark:border-emerald-500/30 dark:bg-emerald-500/10">
          <div>
            <p className="text-sm font-bold text-emerald-900 dark:text-emerald-200">आपकी पूरी कहानी वीडियो तैयार है!</p>
            <p className="text-xs text-emerald-700 dark:text-emerald-300">Format: {exportExt.toUpperCase()} · {project.scenes.length} Scenes</p>
          </div>
          <a
            href={exportUrl}
            download={`${project.title.replace(/\s+/g, '_') || 'talk3d_story'}.${exportExt}`}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800"
          >
            <Download className="h-4 w-4" />
            <span>Download {exportExt.toUpperCase()}</span>
          </a>
        </div>
      )}

      {/* Main Split Workspace: Live 3D Stage (with Drag & Drop) + Compact 5-Tab Inspector */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* Left: Live 3D Stage */}
        <div className="space-y-2.5 lg:col-span-7">
          <TalkingStage3D
            character={leadChar}
            reaction={activeScene.leadReaction}
            action={activeScene.leadAction}
            prop={activeScene.leadProp}
            duet={duetConfig}
            partnerAppearanceOverride={
              activeScene.partnerRealOutfitId && activeScene.partnerRealOutfitId !== 'default'
                ? { realOutfitId: activeScene.partnerRealOutfitId }
                : null
            }
            cameraShot={activeScene.cameraShot}
            autoCameraMovement={autoCameraMovement}
            cameraBehaviorMode={cameraBehaviorMode}
            lightingMood={lightingMood}
            background={bgPreset}
            customBackground={activeCustomBg}
            aspectRatio={project.aspectRatio}
            isPlaying={isPlayingPreview}
            getPlaybackTimeSec={() => (performance.now() - playStartWallRef.current) / 1000}
            visemeTimeline={previewVisemes}
            subtitles={previewSubs}
            subtitleSettings={{
              enabled: project.subtitlesEnabled,
              language: 'hi',
              color: '#FFFFFF',
              backgroundColor: 'rgba(15,23,42,0.7)',
              fontSize: 'md',
              position: 'bottom',
              style: project.subtitleStyle,
            }}
            stageObjects={activeScene.objects}
            interactiveObjects={true}
            selectedObjectId={selectedObjectId}
            selectedActor={selectedActor}
            selectedActorId={selectedExtraActorId}
            extraActors={activeScene.extraActors}
            storySceneForKeyframes={activeScene}
            storyScrubTimeSec={timelineScrubTime}
            activeSpeakerId={activePreviewSpeakerId}
            leadPlacement={activeScene.leadPlacement}
            partnerPlacement={activeScene.partnerPlacement}
            onSelectActor={(role) => {
              setSelectedActor(role);
              if (role) {
                setSelectedObjectId(null);
                setSelectedExtraActorId(null);
                setTimelineTarget({ type: 'actor', id: role });
              }
            }}
            onSelectExtraActor={(actorId) => {
              setSelectedExtraActorId(actorId);
              if (actorId) {
                setSelectedActor(null);
                setSelectedObjectId(null);
                setTimelineTarget({ type: 'actor', id: actorId });
              }
            }}
            onMoveCharacterPlacement={(role, x, z) =>
              handleUpdateCharacterPlacement(role, { x, z })
            }
            onMoveExtraActor={(actorId, x, z) => {
              const cur = (activeScene.extraActors ?? []).find((a) => a.id === actorId);
              if (cur) {
                handleUpdateExtraActor(actorId, { placement: { ...cur.placement, x, z } });
              }
            }}
            onSelectStageObject={(id) => {
              setSelectedObjectId(id);
              if (id) {
                setSelectedActor(null);
                setSelectedExtraActorId(null);
                setTimelineTarget({ type: 'object', id });
              }
            }}
            onMoveStageObject={(id, x, z) => handleUpdateObject(id, { x, z })}
            isPaidUser={isSubscribed}
          />
          <p className="text-center text-xs text-slate-500 dark:text-slate-400">
            मॉडल या किसी भी ऑब्जेक्ट को सीधे 3D स्टेज पर <strong>Drag &amp; Drop</strong> करें, या नीचे स्लाइडर से कहीं भी सटीक फिट करें।
          </p>

          {/* Full Character & Object Control Bar (ALL 6 Characters + Objects, always visible under 3D stage!) */}
          {(() => {
            const extraList = activeScene.extraActors ?? [];
            const activeExtra = selectedExtraActorId
              ? extraList.find((a) => a.id === selectedExtraActorId) ?? null
              : null;
            const activeRole: 'lead' | 'partner' | null =
              !activeExtra && selectedActor && (selectedActor === 'lead' || activeScene.partnerEnabled)
                ? selectedActor
                : null;
            const activePlacement: CharacterStagePlacement | null = activeRole
              ? activeRole === 'lead'
                ? activeScene.leadPlacement
                : activeScene.partnerPlacement
              : activeExtra
                ? activeExtra.placement
                : null;
            const activeAction: ActionType = activeRole
              ? activeRole === 'lead'
                ? activeScene.leadAction
                : activeScene.partnerAction
              : activeExtra
                ? activeExtra.action
                : 'stand';
            const activeReaction: ReactionType = activeRole
              ? activeRole === 'lead'
                ? activeScene.leadReaction
                : activeScene.partnerReaction
              : activeExtra
                ? activeExtra.reaction
                : 'funny';
            const activeProp: PropType = activeRole
              ? activeRole === 'lead'
                ? activeScene.leadProp
                : activeScene.partnerProp
              : activeExtra
                ? activeExtra.prop
                : 'none';
            const activeOutfit: RealOutfitId = activeRole
              ? activeRole === 'lead'
                ? activeScene.leadRealOutfitId || 'default'
                : activeScene.partnerRealOutfitId || 'default'
              : activeExtra
                ? activeExtra.realOutfitId || 'default'
                : 'default';
            const activeActorTargetId = activeRole ?? activeExtra?.id ?? null;

            const updateSelectedActorPlacement = (patch: Partial<CharacterStagePlacement>) => {
              if (activeRole) {
                handleUpdateCharacterPlacement(activeRole, patch);
              } else if (activeExtra) {
                handleUpdateExtraActor(activeExtra.id, {
                  placement: { ...activeExtra.placement, ...patch },
                });
              }
            };

            const updateSelectedActorMeta = (patch: {
              action?: ActionType;
              reaction?: ReactionType;
              prop?: PropType;
              realOutfitId?: RealOutfitId;
            }) => {
              const t = snapTimeSec(timelineScrubTime);
              if (activeRole) {
                updateActiveScene((sc) => {
                  const nextAction =
                    patch.action ?? (activeRole === 'lead' ? sc.leadAction : sc.partnerAction);
                  const nextReaction =
                    patch.reaction ?? (activeRole === 'lead' ? sc.leadReaction : sc.partnerReaction);
                  const nextProp =
                    patch.prop ?? (activeRole === 'lead' ? sc.leadProp : sc.partnerProp);
                  const nextOutfit =
                    patch.realOutfitId ??
                    (activeRole === 'lead' ? sc.leadRealOutfitId : sc.partnerRealOutfitId);
                  const pl = activeRole === 'lead' ? sc.leadPlacement : sc.partnerPlacement;
                  const hasKfs = getTargetKeyframes(sc.keyframes, 'actor', activeRole).length > 0;
                  const nextKfs =
                    hasKfs && (patch.action || patch.reaction)
                      ? upsertStoryKeyframe(sc.keyframes, {
                          targetType: 'actor',
                          targetId: activeRole,
                          timeSec: t,
                          easing: 'easeInOut',
                          x: pl.x,
                          y: pl.y ?? 0,
                          z: pl.z,
                          rotY: pl.rotY,
                          scale: pl.scale ?? 1,
                          action: nextAction,
                          reaction: nextReaction,
                        })
                      : sc.keyframes;
                  return activeRole === 'lead'
                    ? {
                        ...sc,
                        leadAction: nextAction,
                        leadReaction: nextReaction,
                        leadProp: nextProp,
                        leadRealOutfitId: nextOutfit,
                        keyframes: nextKfs,
                      }
                    : {
                        ...sc,
                        partnerAction: nextAction,
                        partnerReaction: nextReaction,
                        partnerProp: nextProp,
                        partnerRealOutfitId: nextOutfit,
                        keyframes: nextKfs,
                      };
                });
              } else if (activeExtra) {
                handleUpdateExtraActor(activeExtra.id, patch);
              }
            };

            const mountedObj =
              activeRole && activePlacement?.mountedObjectId
                ? activeScene.objects.find((o) => o.id === activePlacement.mountedObjectId)
                : undefined;
            const mountedPreset = mountedObj ? getStageObjectPreset(mountedObj.type) : null;

            return (
              <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800/80 dark:bg-[#131B31]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedActor('lead');
                        setSelectedExtraActorId(null);
                        setSelectedObjectId(null);
                        setTimelineTarget({ type: 'actor', id: 'lead' });
                      }}
                      className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                        activeRole === 'lead'
                          ? 'bg-sky-600 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-[#18223D] dark:text-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      Model 1
                    </button>
                    {activeScene.partnerEnabled && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedActor('partner');
                          setSelectedExtraActorId(null);
                          setSelectedObjectId(null);
                          setTimelineTarget({ type: 'actor', id: 'partner' });
                        }}
                        className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                          activeRole === 'partner'
                            ? 'bg-sky-600 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-[#18223D] dark:text-slate-200 dark:hover:bg-slate-700'
                        }`}
                      >
                        Model 2
                      </button>
                    )}
                    {extraList.map((ex, idx) => (
                      <button
                        key={ex.id}
                        type="button"
                        onClick={() => {
                          setSelectedActor(null);
                          setSelectedObjectId(null);
                          setSelectedExtraActorId(ex.id);
                          setTimelineTarget({ type: 'actor', id: ex.id });
                        }}
                        className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                          activeExtra?.id === ex.id
                            ? 'bg-[#7C3AED] text-white'
                            : 'bg-violet-50 text-violet-800 hover:bg-violet-100 dark:bg-violet-500/15 dark:text-violet-200'
                        }`}
                      >
                        {ex.label || `Model ${idx + 3}`}
                      </button>
                    ))}
                    {selectedObj && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedActor(null);
                          setSelectedExtraActorId(null);
                          setTimelineTarget({ type: 'object', id: selectedObj.id });
                        }}
                        className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                          !activeActorTargetId && selectedObj
                            ? 'bg-[#FF4D3D] text-white'
                            : 'bg-red-50 text-[#FF4D3D] hover:bg-red-100 dark:bg-red-500/10'
                        }`}
                      >
                        {getStageObjectPreset(selectedObj.type).hindiLabel}
                      </button>
                    )}
                  </div>

                  {activeActorTargetId && activePlacement && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {activeRole && seatableObjects.length > 0 && !mountedObj && (
                        <select
                          aria-label="Fit on seat or vehicle"
                          value=""
                          onChange={(e) => {
                            if (e.target.value) handleMountCharacter(activeRole, e.target.value);
                          }}
                          className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-800 dark:border-slate-800/80 dark:bg-[#0E1528] dark:text-slate-100"
                        >
                          <option value="">Fit in Vehicle / Seat…</option>
                          {seatableObjects.map((o) => (
                            <option key={o.id} value={o.id}>
                              {getStageObjectPreset(o.type).hindiLabel}
                            </option>
                          ))}
                        </select>
                      )}
                      {activeRole && mountedObj && (
                        <button
                          type="button"
                          onClick={() => handleMountCharacter(activeRole, null)}
                          className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 dark:bg-amber-500/10 dark:text-amber-200"
                        >
                          Unmount (उतारें)
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const tgt = { type: 'actor' as const, id: activeActorTargetId };
                          setTimelineTarget(tgt);
                          handleAddKeyframeAtPlayhead(tgt);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#FF4D3D] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#e53f30]"
                      >
                        <Plus className="h-3 w-3" />
                        Keyframe
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (activeRole) handleResetCharacterPlacement(activeRole);
                          else if (activeExtra) handleResetExtraActorPlacement(activeExtra.id);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reset
                      </button>
                    </div>
                  )}
                </div>

                {/* Actor Mounted Fine-Tune Seat Fit Controls */}
                {activeRole && activePlacement && mountedObj && mountedPreset && (
                  <div className="space-y-2 rounded-xl border border-sky-200/80 bg-sky-50/50 p-2.5 dark:border-sky-500/30 dark:bg-sky-500/10">
                    <p className="text-[11px] font-bold text-sky-900 dark:text-sky-200">
                      Seat Fit Adjustment ({mountedPreset.hindiLabel})
                    </p>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 sm:grid-cols-4">
                      <label className="space-y-0.5">
                        <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                          Seat X ({(activePlacement.offsetX ?? 0).toFixed(2)})
                        </span>
                        <input
                          type="range"
                          min={-0.8}
                          max={0.8}
                          step={0.02}
                          value={activePlacement.offsetX ?? 0}
                          onChange={(e) =>
                            handleUpdateCharacterPlacement(activeRole, {
                              offsetX: Number(e.target.value),
                            })
                          }
                          className="w-full accent-sky-600"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                          Height Y ({(activePlacement.offsetY ?? 0).toFixed(2)})
                        </span>
                        <input
                          type="range"
                          min={-0.6}
                          max={0.8}
                          step={0.02}
                          value={activePlacement.offsetY ?? 0}
                          onChange={(e) =>
                            handleUpdateCharacterPlacement(activeRole, {
                              offsetY: Number(e.target.value),
                            })
                          }
                          className="w-full accent-sky-600"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                          Front/Back ({(activePlacement.offsetZ ?? 0).toFixed(2)})
                        </span>
                        <input
                          type="range"
                          min={-0.8}
                          max={0.8}
                          step={0.02}
                          value={activePlacement.offsetZ ?? 0}
                          onChange={(e) =>
                            handleUpdateCharacterPlacement(activeRole, {
                              offsetZ: Number(e.target.value),
                            })
                          }
                          className="w-full accent-sky-600"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                          Size ({(activePlacement.scale ?? 1).toFixed(2)}×)
                        </span>
                        <input
                          type="range"
                          min={0.45}
                          max={1.8}
                          step={0.02}
                          value={activePlacement.scale ?? 1}
                          onChange={(e) =>
                            handleUpdateCharacterPlacement(activeRole, {
                              scale: Number(e.target.value),
                            })
                          }
                          className="w-full accent-sky-600"
                        />
                      </label>
                    </div>
                  </div>
                )}

                {/* FULL Character Control Panel (ALL 6 Characters: X, Y, Z, Rotate, Size, Nudge, Pose, Reaction, Prop, Outfit!) */}
                {activeActorTargetId && activePlacement && !mountedObj && (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 sm:grid-cols-5">
                      <label className="space-y-0.5">
                        <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                          Left/Right X ({activePlacement.x.toFixed(2)})
                        </span>
                        <input
                          type="range"
                          min={-4.0}
                          max={4.0}
                          step={0.05}
                          value={activePlacement.x}
                          onChange={(e) =>
                            updateSelectedActorPlacement({ x: Number(e.target.value) })
                          }
                          className="w-full accent-sky-600"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                          Height Y ({(activePlacement.y ?? 0).toFixed(2)})
                        </span>
                        <input
                          type="range"
                          min={-0.5}
                          max={2.0}
                          step={0.02}
                          value={activePlacement.y ?? 0}
                          onChange={(e) =>
                            updateSelectedActorPlacement({ y: Number(e.target.value) })
                          }
                          className="w-full accent-sky-600"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                          Front/Back Z ({activePlacement.z.toFixed(2)})
                        </span>
                        <input
                          type="range"
                          min={-3.5}
                          max={2.5}
                          step={0.05}
                          value={activePlacement.z}
                          onChange={(e) =>
                            updateSelectedActorPlacement({ z: Number(e.target.value) })
                          }
                          className="w-full accent-sky-600"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                          Rotate ({Math.round((activePlacement.rotY * 180) / Math.PI)}°)
                        </span>
                        <input
                          type="range"
                          min={-Math.PI}
                          max={Math.PI}
                          step={0.05}
                          value={activePlacement.rotY}
                          onChange={(e) =>
                            updateSelectedActorPlacement({ rotY: Number(e.target.value) })
                          }
                          className="w-full accent-sky-600"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                          Size ({(activePlacement.scale ?? 1).toFixed(2)}×)
                        </span>
                        <input
                          type="range"
                          min={0.4}
                          max={2.0}
                          step={0.02}
                          value={activePlacement.scale ?? 1}
                          onChange={(e) =>
                            updateSelectedActorPlacement({ scale: Number(e.target.value) })
                          }
                          className="w-full accent-sky-600"
                        />
                      </label>
                    </div>

                    {/* Quick Pose, Reaction, Prop & Outfit right in the control bar */}
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                      <select
                        aria-label="Character action or pose"
                        value={activeAction}
                        onChange={(e) =>
                          updateSelectedActorMeta({ action: e.target.value as ActionType })
                        }
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-semibold dark:border-slate-700 dark:bg-[#0E1528]"
                      >
                        {ACTION_PRESETS.map((a) => (
                          <option key={a.id} value={a.id}>Pose: {a.hindiLabel}</option>
                        ))}
                      </select>
                      <select
                        aria-label="Character reaction"
                        value={activeReaction}
                        onChange={(e) =>
                          updateSelectedActorMeta({ reaction: e.target.value as ReactionType })
                        }
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-semibold dark:border-slate-700 dark:bg-[#0E1528]"
                      >
                        {REACTION_PRESETS.map((r) => (
                          <option key={r.id} value={r.id}>Mood: {r.hindiLabel}</option>
                        ))}
                      </select>
                      <select
                        aria-label="Character prop"
                        value={activeProp}
                        onChange={(e) =>
                          updateSelectedActorMeta({ prop: e.target.value as PropType })
                        }
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-semibold dark:border-slate-700 dark:bg-[#0E1528]"
                      >
                        {PROP_PRESETS.map((p) => (
                          <option key={p.id} value={p.id}>Prop: {p.hindiLabel}</option>
                        ))}
                      </select>
                      <select
                        aria-label="Character outfit"
                        value={activeOutfit}
                        onChange={(e) =>
                          updateSelectedActorMeta({
                            realOutfitId: e.target.value as RealOutfitId,
                          })
                        }
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-semibold dark:border-slate-700 dark:bg-[#0E1528]"
                      >
                        {REAL_OUTFIT_PRESETS.map((o) => (
                          <option key={o.id} value={o.id}>Dress: {o.hindiLabel}</option>
                        ))}
                      </select>
                    </div>

                    {/* Face presets + mobile-friendly Nudge buttons */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">Face:</span>
                        {(
                          [
                            { label: 'Front', rad: 0 },
                            { label: 'Left', rad: -Math.PI / 2 },
                            { label: 'Right', rad: Math.PI / 2 },
                            { label: 'Back', rad: Math.PI },
                          ] as const
                        ).map((f) => (
                          <button
                            key={f.label}
                            type="button"
                            onClick={() => updateSelectedActorPlacement({ rotY: f.rad })}
                            className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-sky-500 hover:text-sky-700 dark:border-slate-800/80 dark:bg-[#0E1528] dark:text-slate-200"
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">Move:</span>
                        <button
                          type="button"
                          aria-label="Move character left"
                          onClick={() =>
                            updateSelectedActorPlacement({
                              x: Number(Math.max(-4, activePlacement.x - 0.25).toFixed(2)),
                            })
                          }
                          className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-200"
                        >
                          ◀
                        </button>
                        <button
                          type="button"
                          aria-label="Move character right"
                          onClick={() =>
                            updateSelectedActorPlacement({
                              x: Number(Math.min(4, activePlacement.x + 0.25).toFixed(2)),
                            })
                          }
                          className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-200"
                        >
                          ▶
                        </button>
                        <button
                          type="button"
                          aria-label="Move character up"
                          onClick={() =>
                            updateSelectedActorPlacement({
                              y: Number(Math.min(2, (activePlacement.y ?? 0) + 0.15).toFixed(2)),
                            })
                          }
                          className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-200"
                        >
                          ▲
                        </button>
                        <button
                          type="button"
                          aria-label="Move character down"
                          onClick={() =>
                            updateSelectedActorPlacement({
                              y: Number(Math.max(-0.5, (activePlacement.y ?? 0) - 0.15).toFixed(2)),
                            })
                          }
                          className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-200"
                        >
                          ▼
                        </button>
                        <button
                          type="button"
                          aria-label="Rotate character left"
                          onClick={() =>
                            updateSelectedActorPlacement({
                              rotY: Number((activePlacement.rotY - Math.PI / 12).toFixed(2)),
                            })
                          }
                          className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-200"
                        >
                          ↺
                        </button>
                        <button
                          type="button"
                          aria-label="Rotate character right"
                          onClick={() =>
                            updateSelectedActorPlacement({
                              rotY: Number((activePlacement.rotY + Math.PI / 12).toFixed(2)),
                            })
                          }
                          className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-200"
                        >
                          ↻
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Quick Selected Object Transform Controls directly below stage */}
                {!activeRole && selectedObj && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 sm:grid-cols-4">
                      <label className="space-y-0.5">
                        <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                          Left/Right X ({selectedObj.x.toFixed(2)})
                        </span>
                        <input
                          type="range"
                          min={-3.5}
                          max={3.5}
                          step={0.05}
                          value={selectedObj.x}
                          onChange={(e) =>
                            handleUpdateObject(selectedObj.id, { x: Number(e.target.value) })
                          }
                          className="w-full accent-[#FF4D3D]"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                          Front/Back Z ({selectedObj.z.toFixed(2)})
                        </span>
                        <input
                          type="range"
                          min={-2.5}
                          max={2.0}
                          step={0.05}
                          value={selectedObj.z}
                          onChange={(e) =>
                            handleUpdateObject(selectedObj.id, { z: Number(e.target.value) })
                          }
                          className="w-full accent-[#FF4D3D]"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                          Rotate ({Math.round((selectedObj.rotationY * 180) / Math.PI)}°)
                        </span>
                        <input
                          type="range"
                          min={-Math.PI}
                          max={Math.PI}
                          step={0.08}
                          value={selectedObj.rotationY}
                          onChange={(e) =>
                            handleUpdateObject(selectedObj.id, { rotationY: Number(e.target.value) })
                          }
                          className="w-full accent-[#FF4D3D]"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                          Size ({selectedObj.scale.toFixed(2)}×)
                        </span>
                        <input
                          type="range"
                          min={0.5}
                          max={1.8}
                          step={0.05}
                          value={selectedObj.scale}
                          onChange={(e) =>
                            handleUpdateObject(selectedObj.id, { scale: Number(e.target.value) })
                          }
                          className="w-full accent-[#FF4D3D]"
                        />
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {getStageObjectPreset(selectedObj.type).isSeatable && (
                        <button
                          type="button"
                          onClick={() => handleMountCharacter('lead', selectedObj.id)}
                          className="rounded-md bg-slate-900 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-slate-800 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
                        >
                          Fit Model 1
                        </button>
                      )}
                      {getStageObjectPreset(selectedObj.type).isSeatable && activeScene.partnerEnabled && (
                        <button
                          type="button"
                          onClick={() => handleMountCharacter('partner', selectedObj.id)}
                          className="rounded-md bg-slate-700 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-slate-800"
                        >
                          Fit Model 2
                        </button>
                      )}
                      {getStageObjectPreset(selectedObj.type).isVehicle && (
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateObject(selectedObj.id, { driving: !selectedObj.driving })
                          }
                          className={`rounded-md px-2.5 py-1 text-[10px] font-semibold ${
                            selectedObj.driving
                              ? 'bg-emerald-600 text-white'
                              : 'border border-slate-300 bg-white text-slate-800 dark:border-slate-700 dark:bg-[#131B31] dark:text-slate-100'
                          }`}
                        >
                          {selectedObj.driving ? 'Driving ON' : 'Start Drive'}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Pro Cartoon Video Editor: Visual Keyframe Timeline */}
          <StoryTimelineEditor
            scene={activeScene}
            getCharacterName={(charId) =>
              allCharacters.find((c) => c.id === charId)?.name ?? charId
            }
            scrubTimeSec={timelineScrubTime}
            isPlaying={isPlayingPreview}
            selectedTarget={timelineTarget}
            onSelectTarget={(target) => {
              setTimelineTarget(target);
              if (target.type === 'actor') {
                if (target.id === 'lead' || target.id === 'partner') {
                  setSelectedActor(target.id);
                  setSelectedExtraActorId(null);
                  setSelectedObjectId(null);
                } else {
                  setSelectedActor(null);
                  setSelectedObjectId(null);
                  setSelectedExtraActorId(target.id);
                }
              } else if (target.type === 'object') {
                setSelectedActor(null);
                setSelectedExtraActorId(null);
                setSelectedObjectId(target.id);
              }
            }}
            onScrubTime={(t) => {
              stopPreview();
              setTimelineScrubTime(t);
            }}
            onTogglePlay={() => {
              if (isPlayingPreview) stopPreview();
              else void playSceneAudio(activeScene, false);
            }}
            onRestart={() => {
              stopPreview();
              setTimelineScrubTime(0);
            }}
            onAddKeyframeAtPlayhead={handleAddKeyframeAtPlayhead}
            onUpdateKeyframe={(id: string, patch: Partial<StoryKeyframe>) =>
              updateActiveScene((s) => ({
                ...s,
                keyframes: (s.keyframes ?? []).map((k) => (k.id === id ? { ...k, ...patch } : k)),
              }))
            }
            onDeleteKeyframe={(id: string) =>
              updateActiveScene((s) => ({
                ...s,
                keyframes: removeStoryKeyframe(s.keyframes, id),
              }))
            }
            onClearTargetKeyframes={() =>
              updateActiveScene((s) => ({
                ...s,
                keyframes: clearTargetKeyframes(s.keyframes, timelineTarget.type, timelineTarget.id),
              }))
            }
            onApplyMotionPreset={handleApplyMotionPreset}
            onChangeSceneDuration={(sec) =>
              updateActiveScene((s) => ({ ...s, sceneDurationSec: clampSceneDurationSec(sec) }))
            }
          />

          {/* Scene Timeline Strip */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800/80 dark:bg-[#131B31]">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-xs font-bold text-slate-800 dark:text-slate-100">Scenes Timeline ({project.scenes.length})</h2>
              <button
                type="button"
                onClick={handleAddScene}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Scene</span>
              </button>
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {project.scenes.map((sc, idx) => {
                const active = sc.id === activeScene.id;
                return (
                  <div
                    key={sc.id}
                    className={`min-w-[164px] shrink-0 rounded-xl border p-2.5 transition-colors ${
                      active
                        ? 'border-[#FF4D3D] bg-red-50/50'
                        : 'border-slate-200 bg-slate-50 hover:border-slate-300 dark:border-slate-800/80 dark:bg-[#0E1528] dark:hover:border-slate-600'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSceneId(sc.id);
                        setSelectedObjectId(null);
                      }}
                      className="w-full text-left"
                    >
                      <p className="truncate text-xs font-bold text-slate-900 dark:text-white">{sc.title || `Scene ${idx + 1}`}</p>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {sc.objects.length} obj · {sc.dialogues.length} lines
                      </p>
                    </button>
                    <div className="mt-2 flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Move scene left"
                        disabled={idx === 0}
                        onClick={() => handleMoveScene(sc.id, -1)}
                        className="rounded p-1 text-slate-500 hover:bg-white disabled:opacity-30 dark:text-slate-400 dark:hover:bg-[#18223D]"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Move scene right"
                        disabled={idx === project.scenes.length - 1}
                        onClick={() => handleMoveScene(sc.id, 1)}
                        className="rounded p-1 text-slate-500 hover:bg-white disabled:opacity-30 dark:text-slate-400 dark:hover:bg-[#18223D]"
                      >
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Duplicate scene"
                        onClick={() => handleDuplicateScene(sc.id)}
                        className="rounded p-1 text-slate-500 hover:bg-white dark:text-slate-400 dark:hover:bg-[#18223D]"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Delete scene"
                        onClick={() => handleDeleteScene(sc.id)}
                        className="ml-auto rounded p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-500/15"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: 5-Tab Scene Inspector */}
        <div className="rounded-2xl border border-slate-200 bg-white lg:col-span-5 dark:border-slate-800/80 dark:bg-[#131B31]">
          {/* Inspector Tabs */}
          <div className="grid grid-cols-5 border-b border-slate-200 bg-slate-50 p-1 dark:border-slate-800/80 dark:bg-[#0E1528]">
            {(
              [
                { id: 'objects', label: 'Objects', icon: Car },
                { id: 'cast', label: 'Cast', icon: Users },
                { id: 'scene', label: 'BG', icon: ImagePlus },
                { id: 'dialogues', label: 'Lines', icon: MessageSquare },
                { id: 'audio', label: 'Audio', icon: Volume2 },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = inspectorTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInspectorTab(tab.id)}
                  className={`flex min-h-[40px] flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-semibold transition-colors ${
                    active ? 'bg-white text-[#FF4D3D] shadow-sm dark:bg-[#131B31]' : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="max-h-[640px] space-y-4 overflow-y-auto p-4">
            {/* TAB 1: OBJECTS & VEHICLES (6 Vehicles + 14 Home/Village Objects) */}
            {inspectorTab === 'objects' && (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'All (20)' },
                      { id: 'vehicle', label: 'Vehicles (6)' },
                      { id: 'furniture', label: 'Furniture' },
                      { id: 'home', label: 'Home' },
                      { id: 'village', label: 'Village' },
                    ] as const
                  ).map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setObjectCategory(cat.id)}
                      className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                        objectCategory === cat.id
                          ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-[#18223D] dark:text-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {filteredObjectPresets.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleAddObject(preset.id)}
                      className="flex flex-col items-start rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left transition-colors hover:border-[#FF4D3D] hover:bg-white dark:border-slate-800/80 dark:bg-[#0E1528] dark:hover:bg-[#18223D]"
                    >
                      <span className="flex items-center gap-1 text-xs font-bold text-slate-900 dark:text-white">
                        {preset.isVehicle ? <Car className="h-3.5 w-3.5 text-[#FF4D3D]" /> : <Sofa className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />}
                        <span className="truncate">{preset.hindiLabel}</span>
                      </span>
                      <span className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                        {preset.label}{preset.isSeatable ? ' · Fit' : ''}
                      </span>
                    </button>
                  ))}
                </div>

                {/* Selected Object Transform & Driving Toggle */}
                {selectedObj && (
                  <div className="space-y-3 rounded-xl border border-[#FF4D3D]/30 bg-red-50/40 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        Selected: {getStageObjectPreset(selectedObj.type).hindiLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteObject(selectedObj.id)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Remove</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <label className="space-y-1">
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Left/Right (X: {selectedObj.x})</span>
                        <input
                          type="range"
                          min={-3.5}
                          max={3.5}
                          step={0.05}
                          value={selectedObj.x}
                          onChange={(e) => handleUpdateObject(selectedObj.id, { x: Number(e.target.value) })}
                          className="w-full accent-[#FF4D3D]"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Front/Back (Z: {selectedObj.z})</span>
                        <input
                          type="range"
                          min={-2.5}
                          max={2.0}
                          step={0.05}
                          value={selectedObj.z}
                          onChange={(e) => handleUpdateObject(selectedObj.id, { z: Number(e.target.value) })}
                          className="w-full accent-[#FF4D3D]"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Rotate ({Math.round((selectedObj.rotationY * 180) / Math.PI)}°)</span>
                        <input
                          type="range"
                          min={-Math.PI}
                          max={Math.PI}
                          step={0.08}
                          value={selectedObj.rotationY}
                          onChange={(e) => handleUpdateObject(selectedObj.id, { rotationY: Number(e.target.value) })}
                          className="w-full accent-[#FF4D3D]"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Size ({selectedObj.scale.toFixed(2)}×)</span>
                        <input
                          type="range"
                          min={0.5}
                          max={1.8}
                          step={0.05}
                          value={selectedObj.scale}
                          onChange={(e) => handleUpdateObject(selectedObj.id, { scale: Number(e.target.value) })}
                          className="w-full accent-[#FF4D3D]"
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {QUICK_COLORS.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`Color ${hex}`}
                          onClick={() => handleUpdateObject(selectedObj.id, { color: hex })}
                          className={`h-6 w-6 rounded-full border ${
                            selectedObj.color === hex ? 'ring-2 ring-slate-900 ring-offset-1' : 'border-slate-300 dark:border-slate-700'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {getStageObjectPreset(selectedObj.type).isSeatable && (
                        <button
                          type="button"
                          onClick={() => handleMountCharacter('lead', selectedObj.id)}
                          className="rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
                        >
                          {getStageObjectPreset(selectedObj.type).isVehicle
                            ? 'Model 1 को गाड़ी में बैठाएँ'
                            : 'Model 1 को इस पर बैठाएँ'}
                        </button>
                      )}
                      {getStageObjectPreset(selectedObj.type).isVehicle && (
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateObject(selectedObj.id, { driving: !selectedObj.driving })
                          }
                          className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold ${
                            selectedObj.driving
                              ? 'bg-emerald-600 text-white'
                              : 'border border-slate-300 bg-white text-slate-800 dark:border-slate-700 dark:bg-[#131B31] dark:text-slate-100'
                          }`}
                        >
                          {selectedObj.driving ? 'Driving ON (पहिए घूम रहे हैं)' : 'Start Driving Animation'}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* List of objects currently on stage */}
                {activeScene.objects.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">स्टेज पर रखे Objects ({activeScene.objects.length}):</p>
                    {activeScene.objects.map((o) => {
                      const pr = getStageObjectPreset(o.type);
                      return (
                        <div
                          key={o.id}
                          onClick={() => setSelectedObjectId(o.id)}
                          className={`flex cursor-pointer items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs ${
                            selectedObjectId === o.id
                              ? 'border-[#FF4D3D] bg-red-50/50 font-semibold'
                              : 'border-slate-200 bg-white dark:border-slate-800/80 dark:bg-[#131B31]'
                          }`}
                        >
                          <span>{pr.hindiLabel} · ({o.x}, {o.z})</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteObject(o.id);
                            }}
                            className="text-red-500 hover:text-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: CAST, OUTFITS & VEHICLE MOUNTING */}
            {inspectorTab === 'cast' && (
              <div className="space-y-4">
                <div className="space-y-2.5 rounded-xl border border-slate-200 p-3 dark:border-slate-800/80">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">Lead Character (Model 1)</p>
                  <select
                    value={activeScene.leadCharacterId}
                    onChange={(e) => updateActiveScene((s) => ({ ...s, leadCharacterId: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold dark:border-slate-800/80 dark:bg-[#0E1528]"
                  >
                    {allCharacters.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      aria-label="Lead outfit"
                      value={activeScene.leadRealOutfitId || 'default'}
                      onChange={(e) => updateActiveScene((s) => ({ ...s, leadRealOutfitId: e.target.value as RealOutfitId }))}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-800/80 dark:bg-[#131B31]"
                    >
                      {REAL_OUTFIT_PRESETS.map((o) => (
                        <option key={o.id} value={o.id}>{o.hindiLabel}</option>
                      ))}
                    </select>
                    <select
                      aria-label="Lead action"
                      value={activeScene.leadAction}
                      onChange={(e) => updateActiveScene((s) => ({ ...s, leadAction: e.target.value as ActionType }))}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-800/80 dark:bg-[#131B31]"
                    >
                      {ACTION_PRESETS.map((a) => (
                        <option key={a.id} value={a.id}>{a.hindiLabel}</option>
                      ))}
                    </select>
                    <select
                      aria-label="Lead reaction"
                      value={activeScene.leadReaction}
                      onChange={(e) => updateActiveScene((s) => ({ ...s, leadReaction: e.target.value as ReactionType }))}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-800/80 dark:bg-[#131B31]"
                    >
                      {REACTION_PRESETS.map((r) => (
                        <option key={r.id} value={r.id}>{r.hindiLabel}</option>
                      ))}
                    </select>
                    <select
                      aria-label="Lead prop"
                      value={activeScene.leadProp}
                      onChange={(e) => updateActiveScene((s) => ({ ...s, leadProp: e.target.value as PropType }))}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-800/80 dark:bg-[#131B31]"
                    >
                      {PROP_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>{p.hindiLabel}</option>
                      ))}
                    </select>
                  </div>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Fit on Vehicle / Seat:</span>
                    <select
                      value={activeScene.leadPlacement.mountedObjectId || ''}
                      onChange={(e) => handleMountCharacter('lead', e.target.value || null)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-800/80 dark:bg-[#131B31]"
                    >
                      <option value="">Free Standing (जमीन पर खड़ा)</option>
                      {seatableObjects.map((o) => (
                        <option key={o.id} value={o.id}>
                          {getStageObjectPreset(o.type).hindiLabel} ({o.x}, {o.z})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Partner Character */}
                <div className="space-y-2.5 rounded-xl border border-slate-200 p-3 dark:border-slate-800/80">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">2nd Character (Duet / Dialogue)</p>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold">
                      <input
                        type="checkbox"
                        checked={activeScene.partnerEnabled}
                        onChange={(e) => updateActiveScene((s) => ({ ...s, partnerEnabled: e.target.checked }))}
                        className="accent-[#FF4D3D]"
                      />
                      <span>Enable</span>
                    </label>
                  </div>
                  {activeScene.partnerEnabled && (
                    <>
                      <select
                        value={activeScene.partnerCharacterId}
                        onChange={(e) => updateActiveScene((s) => ({ ...s, partnerCharacterId: e.target.value }))}
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold dark:border-slate-800/80 dark:bg-[#0E1528]"
                      >
                        {allCharacters.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          aria-label="Partner outfit"
                          value={activeScene.partnerRealOutfitId || 'default'}
                          onChange={(e) =>
                            updateActiveScene((s) => ({
                              ...s,
                              partnerRealOutfitId: e.target.value as RealOutfitId,
                            }))
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-800/80 dark:bg-[#131B31]"
                        >
                          {REAL_OUTFIT_PRESETS.map((o) => (
                            <option key={o.id} value={o.id}>{o.hindiLabel}</option>
                          ))}
                        </select>
                        <select
                          aria-label="Partner action"
                          value={activeScene.partnerAction}
                          onChange={(e) => updateActiveScene((s) => ({ ...s, partnerAction: e.target.value as ActionType }))}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-800/80 dark:bg-[#131B31]"
                        >
                          {ACTION_PRESETS.map((a) => (
                            <option key={a.id} value={a.id}>{a.hindiLabel}</option>
                          ))}
                        </select>
                        <select
                          aria-label="Partner reaction"
                          value={activeScene.partnerReaction}
                          onChange={(e) => updateActiveScene((s) => ({ ...s, partnerReaction: e.target.value as ReactionType }))}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-800/80 dark:bg-[#131B31]"
                        >
                          {REACTION_PRESETS.map((r) => (
                            <option key={r.id} value={r.id}>{r.hindiLabel}</option>
                          ))}
                        </select>
                        <select
                          aria-label="Partner prop"
                          value={activeScene.partnerProp}
                          onChange={(e) =>
                            updateActiveScene((s) => ({
                              ...s,
                              partnerProp: e.target.value as PropType,
                            }))
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-800/80 dark:bg-[#131B31]"
                        >
                          {PROP_PRESETS.map((p) => (
                            <option key={p.id} value={p.id}>{p.hindiLabel}</option>
                          ))}
                        </select>
                      </div>
                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Partner Fit on Vehicle / Seat:</span>
                        <select
                          value={activeScene.partnerPlacement.mountedObjectId || ''}
                          onChange={(e) => handleMountCharacter('partner', e.target.value || null)}
                          className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-800/80 dark:bg-[#131B31]"
                        >
                          <option value="">Free Standing (जमीन पर खड़ा)</option>
                          {seatableObjects.map((o) => (
                            <option key={o.id} value={o.id}>
                              {getStageObjectPreset(o.type).hindiLabel} ({o.x}, {o.z})
                            </option>
                          ))}
                        </select>
                      </label>
                    </>
                  )}
                </div>

                {/* Extra Characters (Model 3, 4, 5, 6 — Full Cartoon Cast!) */}
                <div className="space-y-2.5 rounded-xl border border-violet-200 bg-violet-50/40 p-3 dark:border-violet-500/30 dark:bg-violet-500/10">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        More Characters · और कैरेक्टर ({(activeScene.extraActors?.length ?? 0)}/{MAX_EXTRA_STORY_ACTORS})
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        एक सीन में कुल 6 कैरेक्टर तक जोड़ें और हर किसी को टाइमलाइन से चलाएँ!
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={(activeScene.extraActors?.length ?? 0) >= MAX_EXTRA_STORY_ACTORS}
                      onClick={handleAddExtraActor}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#7C3AED] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#6D28D9] disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Character
                    </button>
                  </div>

                  {(activeScene.extraActors ?? []).map((extra, idx) => (
                    <div
                      key={extra.id}
                      onClick={() => {
                        setSelectedActor(null);
                        setSelectedObjectId(null);
                        setSelectedExtraActorId(extra.id);
                        setTimelineTarget({ type: 'actor', id: extra.id });
                      }}
                      className={`space-y-2 rounded-lg border bg-white p-2.5 dark:bg-[#131B31] ${
                        selectedExtraActorId === extra.id
                          ? 'border-[#7C3AED] ring-1 ring-[#7C3AED]'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                          {extra.label || `Model ${idx + 3}`}
                        </span>
                        <button
                          type="button"
                          aria-label={`Remove ${extra.label || `Model ${idx + 3}`}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveExtraActor(extra.id);
                          }}
                          className="text-red-500 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <select
                        value={extra.characterId}
                        onChange={(e) => handleUpdateExtraActor(extra.id, { characterId: e.target.value })}
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-[#0E1528]"
                      >
                        {allCharacters.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                      <div className="grid grid-cols-2 gap-1.5">
                        <select
                          aria-label="Extra actor action"
                          value={extra.action}
                          onChange={(e) => handleUpdateExtraActor(extra.id, { action: e.target.value as ActionType })}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-[#0E1528]"
                        >
                          {ACTION_PRESETS.map((a) => (
                            <option key={a.id} value={a.id}>{a.hindiLabel}</option>
                          ))}
                        </select>
                        <select
                          aria-label="Extra actor reaction"
                          value={extra.reaction}
                          onChange={(e) => handleUpdateExtraActor(extra.id, { reaction: e.target.value as ReactionType })}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-[#0E1528]"
                        >
                          {REACTION_PRESETS.map((r) => (
                            <option key={r.id} value={r.id}>{r.hindiLabel}</option>
                          ))}
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <select
                          aria-label="Extra actor prop"
                          value={extra.prop}
                          onChange={(e) => handleUpdateExtraActor(extra.id, { prop: e.target.value as PropType })}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-[#0E1528]"
                        >
                          {PROP_PRESETS.map((p) => (
                            <option key={p.id} value={p.id}>{p.hindiLabel}</option>
                          ))}
                        </select>
                        <select
                          aria-label="Extra actor outfit"
                          value={extra.realOutfitId || 'default'}
                          onChange={(e) => handleUpdateExtraActor(extra.id, { realOutfitId: e.target.value as RealOutfitId })}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-[#0E1528]"
                        >
                          {REAL_OUTFIT_PRESETS.map((o) => (
                            <option key={o.id} value={o.id}>{o.hindiLabel}</option>
                          ))}
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                        <label>
                          X ({extra.placement.x.toFixed(1)})
                          <input
                            type="range"
                            min={-4.0}
                            max={4.0}
                            step={0.1}
                            value={extra.placement.x}
                            onChange={(e) =>
                              handleUpdateExtraActor(extra.id, {
                                placement: { ...extra.placement, x: Number(e.target.value) },
                              })
                            }
                            className="w-full accent-[#7C3AED]"
                          />
                        </label>
                        <label>
                          Y ({(extra.placement.y ?? 0).toFixed(2)})
                          <input
                            type="range"
                            min={-0.5}
                            max={2.0}
                            step={0.05}
                            value={extra.placement.y ?? 0}
                            onChange={(e) =>
                              handleUpdateExtraActor(extra.id, {
                                placement: { ...extra.placement, y: Number(e.target.value) },
                              })
                            }
                            className="w-full accent-[#7C3AED]"
                          />
                        </label>
                        <label>
                          Z ({extra.placement.z.toFixed(1)})
                          <input
                            type="range"
                            min={-3.5}
                            max={2.5}
                            step={0.1}
                            value={extra.placement.z}
                            onChange={(e) =>
                              handleUpdateExtraActor(extra.id, {
                                placement: { ...extra.placement, z: Number(e.target.value) },
                              })
                            }
                            className="w-full accent-[#7C3AED]"
                          />
                        </label>
                        <label>
                          Rot ({Math.round((extra.placement.rotY * 180) / Math.PI)}°)
                          <input
                            type="range"
                            min={-Math.PI}
                            max={Math.PI}
                            step={0.05}
                            value={extra.placement.rotY}
                            onChange={(e) =>
                              handleUpdateExtraActor(extra.id, {
                                placement: { ...extra.placement, rotY: Number(e.target.value) },
                              })
                            }
                            className="w-full accent-[#7C3AED]"
                          />
                        </label>
                        <label className="col-span-2">
                          Size ({(extra.placement.scale ?? 1).toFixed(2)}×)
                          <input
                            type="range"
                            min={0.4}
                            max={2.0}
                            step={0.02}
                            value={extra.placement.scale ?? 1}
                            onChange={(e) =>
                              handleUpdateExtraActor(extra.id, {
                                placement: { ...extra.placement, scale: Number(e.target.value) },
                              })
                            }
                            className="w-full accent-[#7C3AED]"
                          />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 3: BACKGROUND, CUSTOM UPLOAD, CAMERA & TRANSITION */}
            {inspectorTab === 'scene' && (
              <div className="space-y-4">
                <label className="block space-y-1">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Scene Title</span>
                  <input
                    type="text"
                    value={activeScene.title}
                    onChange={(e) => updateActiveScene((s) => ({ ...s, title: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold dark:border-slate-800/80 dark:bg-[#0E1528]"
                  />
                </label>

                <div className="space-y-2">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">अपना खुद का बैकग्राउंड अपलोड करें</span>
                  <input
                    ref={bgFileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadCustomBackground(f);
                      e.target.value = '';
                    }}
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => bgFileInputRef.current?.click()}
                      className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:border-[#FF4D3D] hover:bg-white dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-200 dark:hover:bg-[#18223D]"
                    >
                      <Upload className="h-4 w-4 text-[#FF4D3D]" />
                      <span>{activeScene.customBgName || 'Upload Background Image'}</span>
                    </button>
                    {activeScene.customBgDataUrl && (
                      <button
                        type="button"
                        onClick={() => updateActiveScene((s) => ({ ...s, customBgDataUrl: null, customBgName: null }))}
                        className="rounded-xl border border-slate-200 px-3 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-slate-800/80 dark:hover:bg-red-500/15"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">Camera Shot</span>
                    <select
                      value={activeScene.cameraShot}
                      onChange={(e) => updateActiveScene((s) => ({ ...s, cameraShot: e.target.value as StoryScene['cameraShot'] }))}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-800/80 dark:bg-[#131B31]"
                    >
                      {CAMERA_SHOT_PRESETS.map((cs) => (
                        <option key={cs.id} value={cs.id}>{cs.hindiLabel} ({cs.label})</option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">Transition</span>
                    <select
                      value={activeScene.transition}
                      onChange={(e) => updateActiveScene((s) => ({ ...s, transition: e.target.value as 'cut' | 'fade' }))}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs dark:border-slate-800/80 dark:bg-[#131B31]"
                    >
                      <option value="cut">Cut (तुरंत)</option>
                      <option value="fade">Fade (स्मूथ)</option>
                    </select>
                  </label>
                </div>

                {/* 3-Mode Camera + Lighting Mood + Scene Ambience */}
                <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800/80 dark:bg-[#0E1528]">
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'smooth-auto', label: 'Auto Smooth' },
                        { id: 'podcast-cut', label: 'Podcast Cut' },
                        { id: 'static', label: 'Static OFF' },
                      ] as Array<{ id: CameraBehaviorMode; label: string }>
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setCameraBehaviorMode(m.id)}
                        className={`min-h-[34px] rounded-md px-2 py-1 text-[11px] font-bold transition-colors ${
                          cameraBehaviorMode === m.id
                            ? 'bg-emerald-600 text-white'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#131B31] dark:text-slate-200'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Lighting mood"
                      value={lightingMood}
                      onChange={(e) => setLightingMood(e.target.value as LightingMoodId)}
                      className="min-h-[34px] flex-1 rounded-md border border-slate-200 bg-white px-2 text-xs font-semibold dark:border-slate-700 dark:bg-[#131B31]"
                    >
                      {LIGHTING_MOOD_PRESETS.map((lm) => (
                        <option key={lm.id} value={lm.id}>
                          Light: {lm.label} ({lm.hindiLabel})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={sceneAmbienceEnabled}
                      onClick={() => setSceneAmbienceEnabled((v) => !v)}
                      className={`min-h-[34px] shrink-0 rounded-md px-2.5 text-[11px] font-bold ${
                        sceneAmbienceEnabled
                          ? 'bg-emerald-600 text-white'
                          : 'border border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-[#131B31] dark:text-slate-200'
                      }`}
                    >
                      Ambience {sceneAmbienceEnabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>

                {/* 4-Button Seating Mode for Scene Characters (Auto-aligns with chairs/sofas/desks) */}
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800/80 dark:bg-[#0E1528]">
                  <span className="mb-1.5 block text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    Seating Mode · बैठना / खड़ा रहना
                  </span>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {(
                      activeScene.partnerEnabled
                        ? [
                            { key: 'both-sit', label: 'Both Sit', left: 'sit' as ActionType, right: 'sit' as ActionType },
                            { key: 'both-stand', label: 'Both Stand', left: 'stand' as ActionType, right: 'stand' as ActionType },
                            { key: 'l-sit-r-stand', label: 'L Sit · R Stand', left: 'sit' as ActionType, right: 'stand' as ActionType },
                            { key: 'l-stand-r-sit', label: 'L Stand · R Sit', left: 'stand' as ActionType, right: 'sit' as ActionType },
                          ]
                        : [
                            { key: 'solo-sit', label: 'Sit · बैठें', left: 'sit' as ActionType, right: 'sit' as ActionType },
                            { key: 'solo-stand', label: 'Stand · खड़े', left: 'stand' as ActionType, right: 'stand' as ActionType },
                          ]
                    ).map((opt) => {
                      const lSit = isSeatedActionType(activeScene.leadAction);
                      const rSit = isSeatedActionType(activeScene.partnerAction);
                      const isActive = activeScene.partnerEnabled
                        ? (opt.left === 'sit' ? lSit : !lSit) && (opt.right === 'sit' ? rSit : !rSit)
                        : opt.left === 'sit' ? lSit : !lSit;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() =>
                            updateActiveScene((s) => {
                              const leadPose = resolveSceneCharacterPlacement(s.backgroundId, s.partnerEnabled, 'left', opt.left);
                              const partnerPose = resolveSceneCharacterPlacement(s.backgroundId, true, 'right', opt.right);
                              return {
                                ...s,
                                leadAction: opt.left,
                                partnerAction: s.partnerEnabled ? opt.right : s.partnerAction,
                                leadPlacement: {
                                  ...s.leadPlacement,
                                  mountedObjectId: null,
                                  x: leadPose.x,
                                  y: leadPose.y,
                                  z: leadPose.z,
                                  rotY: leadPose.rotY,
                                },
                                partnerPlacement: s.partnerEnabled
                                  ? {
                                      ...s.partnerPlacement,
                                      mountedObjectId: null,
                                      x: partnerPose.x,
                                      y: partnerPose.y,
                                      z: partnerPose.z,
                                      rotY: partnerPose.rotY,
                                    }
                                  : s.partnerPlacement,
                              };
                            })
                          }
                          className={`min-h-[36px] rounded-md px-2 py-1 text-[10px] font-bold transition-colors ${
                            isActive
                              ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#131B31] dark:text-slate-200'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Built-in 3D &amp; Scenic Backgrounds</span>
                  <div className="grid grid-cols-2 gap-2">
                    {BACKGROUND_PRESETS.map((bg) => (
                      <button
                        key={bg.id}
                        type="button"
                        onClick={() =>
                          updateActiveScene((s) => ({
                            ...s,
                            backgroundId: bg.id,
                            customBgDataUrl: null,
                            customBgName: null,
                          }))
                        }
                        className={`flex items-center gap-2 rounded-xl border p-2 text-left text-xs transition-colors ${
                          activeScene.backgroundId === bg.id && !activeScene.customBgDataUrl
                            ? 'border-[#FF4D3D] bg-red-50/40 font-bold'
                            : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800/80 dark:bg-[#131B31] dark:hover:border-slate-600'
                        }`}
                      >
                        <span
                          className="h-7 w-7 shrink-0 rounded-md border border-black/10"
                          style={{ background: bg.previewCss }}
                        />
                        <span className="truncate">{bg.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: DIALOGUE LINES + TTS / RECORD / UPLOAD */}
            {inspectorTab === 'dialogues' && (
              <div className="space-y-3">
                <input
                  ref={lineAudioInputRef}
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f && pendingUploadLineIdRef.current) {
                      void handleUploadLineAudio(pendingUploadLineIdRef.current, f);
                    }
                    e.target.value = '';
                  }}
                />
                {activeScene.dialogues.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      updateActiveScene((s) => ({
                        ...s,
                        dialogues: s.dialogues.map((d) => {
                          const hit = detectReactionFromDialogue(d.text);
                          return hit ? { ...d, reaction: hit.reaction } : d;
                        }),
                      }))
                    }
                    className="inline-flex w-full min-h-[36px] items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-200 dark:hover:bg-emerald-500/20"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Auto-Set Reactions from Dialogues · डायलॉग से रिएक्शन सेट करें
                  </button>
                )}
                {activeScene.dialogues.map((line, i) => {
                  const hasAudio = lineAudioReadyIds.has(line.id);
                  const isBusy = busyLineId === line.id;
                  const isRec = recordingLineId === line.id;
                  return (
                    <div key={line.id} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800/80 dark:bg-[#0E1528]/70">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Line {i + 1}</span>
                          <select
                            value={resolveDialogueSpeakerId(line)}
                            onChange={(e) => {
                              const nextSpeakerId = e.target.value;
                              const nextLegacySpeaker: 'left' | 'right' =
                                nextSpeakerId === 'partner' ? 'right' : 'left';
                              updateActiveScene((s) => ({
                                ...s,
                                dialogues: s.dialogues.map((d) =>
                                  d.id === line.id
                                    ? { ...d, speaker: nextLegacySpeaker, speakerId: nextSpeakerId }
                                    : d
                                ),
                              }));
                            }}
                            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold dark:border-slate-800/80 dark:bg-[#131B31]"
                          >
                            {getSceneActorsList(activeScene).map((actor) => (
                              <option key={actor.id} value={actor.id}>
                                {allCharacters.find((c) => c.id === actor.characterId)?.name ?? actor.roleLabel} ({actor.roleLabel})
                              </option>
                            ))}
                          </select>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateActiveScene((s) => ({
                              ...s,
                              dialogues: s.dialogues.filter((d) => d.id !== line.id),
                            }))
                          }
                          className="text-red-500 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <textarea
                        rows={2}
                        value={line.text}
                        onChange={(e) => {
                          const nextText = e.target.value;
                          const hit = detectReactionFromDialogue(nextText);
                          updateActiveScene((s) => ({
                            ...s,
                            dialogues: s.dialogues.map((d) =>
                              d.id === line.id
                                ? { ...d, text: nextText, reaction: hit ? hit.reaction : d.reaction }
                                : d
                            ),
                          }));
                        }}
                        placeholder="यहाँ डायलॉग लिखें…"
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-[#FF4D3D] focus:outline-none dark:border-slate-800/80 dark:bg-[#131B31] dark:text-white"
                      />

                      <div className="grid grid-cols-2 gap-1.5">
                        <select
                          aria-label="TTS Voice"
                          value={line.voiceId}
                          onChange={(e) =>
                            updateActiveScene((s) => ({
                              ...s,
                              dialogues: s.dialogues.map((d) =>
                                d.id === line.id ? { ...d, voiceId: e.target.value } : d
                              ),
                            }))
                          }
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-800/80 dark:bg-[#131B31]"
                        >
                          {voices.map((v) => (
                            <option key={v.id} value={v.id}>{v.name}</option>
                          ))}
                        </select>
                        <select
                          aria-label="Line Reaction"
                          value={line.reaction}
                          onChange={(e) =>
                            updateActiveScene((s) => ({
                              ...s,
                              dialogues: s.dialogues.map((d) =>
                                d.id === line.id ? { ...d, reaction: e.target.value as ReactionType } : d
                              ),
                            }))
                          }
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-800/80 dark:bg-[#131B31]"
                        >
                          {REACTION_PRESETS.map((r) => (
                            <option key={r.id} value={r.id}>{r.hindiLabel}</option>
                          ))}
                        </select>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleGenerateLineTts(line)}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
                        >
                          {isBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Volume2 className="h-3 w-3" />}
                          <span>AI Voice</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleStartLineRecord(line.id)}
                          className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold ${
                            isRec
                              ? 'bg-red-600 text-white'
                              : 'border border-slate-200 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#1E293B]'
                          }`}
                        >
                          {isRec ? <Square className="h-3 w-3" /> : <Mic className="h-3 w-3" />}
                          <span>{isRec ? 'Stop' : 'Record'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            pendingUploadLineIdRef.current = line.id;
                            lineAudioInputRef.current?.click();
                          }}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#1E293B]"
                        >
                          <Upload className="h-3 w-3" />
                          <span>Upload</span>
                        </button>
                        {hasAudio && (
                          <span className="ml-auto text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                            Ready ({line.durationSec ?? 0}s)
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={() =>
                    updateActiveScene((s) => ({
                      ...s,
                      dialogues: [
                        ...s.dialogues,
                        {
                          id: `dlg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                          speaker: s.partnerEnabled && s.dialogues.length % 2 === 1 ? 'right' : 'left',
                          text: '',
                          voiceId: 'hi-IN-MadhurNeural',
                          audioSource: 'tts',
                          reaction: 'funny',
                          action: s.leadAction,
                          voiceEffect: 'original',
                        },
                      ],
                    }))
                  }
                  className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 text-xs font-semibold text-slate-700 hover:border-[#FF4D3D] hover:text-[#FF4D3D] dark:border-slate-700 dark:text-slate-200"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Dialogue Line</span>
                </button>
              </div>
            )}

            {/* TAB 5: AUDIO & SUBTITLES */}
            {inspectorTab === 'audio' && (
              <div className="space-y-4">
                <label className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs font-bold dark:border-slate-800/80">
                  <span>Show Subtitles in Story Video</span>
                  <input
                    type="checkbox"
                    checked={project.subtitlesEnabled}
                    onChange={(e) => setProject((p) => ({ ...p, subtitlesEnabled: e.target.checked }))}
                    className="h-4 w-4 accent-[#FF4D3D]"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Subtitle Style</span>
                  <select
                    value={project.subtitleStyle}
                    onChange={(e) => setProject((p) => ({ ...p, subtitleStyle: e.target.value as SubtitleStyle }))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-800/80 dark:bg-[#131B31]"
                  >
                    <option value="bold-reel">Bold Reel (Shorts Style)</option>
                    <option value="karaoke">Karaoke Highlight</option>
                    <option value="classic">Classic Clean</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Scene Background Music</span>
                  <select
                    value={activeScene.musicMood}
                    onChange={(e) => updateActiveScene((s) => ({ ...s, musicMood: e.target.value as MusicMood }))}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-800/80 dark:bg-[#131B31]"
                  >
                    <option value="none">No Music</option>
                    <option value="comedy">Comedy</option>
                    <option value="romantic">Romantic</option>
                    <option value="sad">Sad / Emotional</option>
                    <option value="dramatic">Dramatic / Action</option>
                  </select>
                </label>

                <button
                  type="button"
                  onClick={() => void playSceneAudio(activeScene, false)}
                  className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 text-xs font-bold text-white hover:bg-slate-800 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
                >
                  <Play className="h-4 w-4" />
                  <span>Preview Active Scene</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
