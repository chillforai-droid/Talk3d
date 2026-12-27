import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Mic,
  Square,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  Volume2,
  VolumeX,
  Film,
  Download,
  Share2,
  Subtitles,
  Image as ImageIcon,
  Music,
  Upload,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Loader2,
  SlidersHorizontal,
  Box,
  Camera,
  Clapperboard,
  Footprints,
  Plus,
  Wand2,
  X,
  Crown,
  Flame,
  Newspaper,
  Users,
  Zap,
  ArrowLeftRight,
  Search,
  Check,
  ChevronUp,
  ChevronDown,
  MessageSquare,
  Palette,
  Bookmark,
  BadgeCheck,
  Lock,
  Shirt,
  Maximize2,
  Minimize2,
  Pin,
  PinOff,
  Sun,
  History,
  RectangleVertical,
  Copy,
} from 'lucide-react';
import { StudioAccordion } from './StudioAccordion';
import {
  clearModelAppearanceOverride,
  loadSavedAppearanceOverrides,
  saveModelAppearanceOverride,
} from '../engine/characterGenerator/characterStore';
import {
  ACTION_PRESETS,
  APP_CONFIG,
  applyAppearanceOverride,
  BACKGROUND_PRESETS,
  CAMERA_SHOT_PRESETS,
  CHARACTERS,
  FURNITURE_SEATING_SCENE_IDS,
  getActionPreset,
  getBackgroundById,
  getBaseEmotionForReaction,
  getCharacterById,
  getMemeSfxPreset,
  getReactionPreset,
  isSeatedActionType,
  isSubscriptionActive,
  LIGHTING_MOOD_PRESETS,
  MEME_SFX_PRESETS,
  PARTICLE_EFFECTS,
  PROP_PRESETS,
  REACTION_PRESETS,
  REAL_OUTFIT_PRESETS,
  SCENIC_ENVIRONMENT_IDS,
  SCRIPT_IDEA_PRESETS,
  VIDEO_COLOR_FILTERS,
  VIRAL_TEMPLATES,
  VOICE_EFFECT_PRESETS,
  WARDROBE_HAIR_SWATCHES,
  WARDROBE_OUTFIT_SWATCHES,
  WARDROBE_SKIN_SWATCHES,
} from '../config/appConfig';
import type {
  ActionType,
  AspectRatio,
  CameraBehaviorMode,
  CameraFxConfig,
  CameraShotType,
  ChannelBrandingConfig,
  CharacterAppearanceOverride,
  CharacterConfig,
  CreditWalletState,
  CustomBackgroundConfig,
  CustomCharacterGender,
  CustomHairPreset,
  CustomOutfitType,
  CustomRigModel,
  DuetConfig,
  DuetDialogueTurn,
  DuetSpeakerMode,
  ExportFeedbackContext,
  ExportQuality,
  FeedbackSubmitPayload,
  IntroCardConfig,
  LightingMoodId,
  MemeSfxType,
  MusicMood,
  OverlayMode,
  ParticleEffectType,
  ProjectRecord,
  PropType,
  ReactionType,
  RealOutfitId,
  RecentExportItem,
  RenderQualityMode,
  ScenePresetRecord,
  SfxEvent,
  SubtitleLanguage,
  SubtitleSegment,
  SubtitleSettings,
  SubtitleStyle,
  TalkingMotionIntensity,
  ThumbnailOverlayConfig,
  TimelineCue,
  VideoColorFilter,
  ViralOverlayConfig,
  ViralTemplatePreset,
  VisemeFrame,
  VoiceEffectType,
  WatermarkCorner,
} from '../types/talk3d';
import { customRigToCharacterConfig } from '../config/appConfig';
import { TalkingStage3D } from './TalkingStage3D';
import { PostExportFeedbackModal } from './FeedbackView';
import { ImageTo3DWorkspace } from './ImageTo3DWorkspace';
import { InsufficientCreditsNotice } from './CreditWallet';
import { TextToSpeechAvatarPanel } from './TextToSpeechAvatarPanel';
import {
  BillingApiError,
  buildIdempotencyKey,
  commitCredits,
  releaseCredits,
  reserveCredits,
} from '../services/billingService';
import { VoiceRecorderSession } from '../engine/voiceRecorder';
import {
  analyzeAudioBufferToVisemeTimeline,
  decodeAudioBlob,
  DEFAULT_LIPSYNC_FPS,
} from '../engine/lipSyncEngine';
import {
  exportTalkingAvatarVideo,
  VideoExportCancelledError,
  type VideoExportResult,
} from '../engine/videoExporter';
import { exportHdThumbnailPoster } from '../engine/thumbnailPosterExporter';
import {
  applyVoiceEffectToBuffer,
  audioBufferToWavBlob,
  renderProceduralMusicTrack,
} from '../engine/backgroundMusic';
import {
  createLiveSceneAmbienceController,
  getSceneAmbienceLabel,
  hasSceneAmbience,
} from '../engine/sceneAmbience';
import { playMemeSfxLive } from '../engine/memeSfxEngine';
import { exportCharacterToGlb } from '../engine/gltfCharacterAdapter';
import {
  buildSegmentsFromLiveTranscript,
  transcribeRecordedAudio,
} from '../services/subtitleService';
import {
  loadChannelBranding,
  loadMediaBlob,
  saveChannelBranding,
  saveMediaBlob,
} from '../services/localMediaStore';
import { getCachedCharacterSnapshot } from '../engine/thumbnailRenderer';
import { stitchDuetDialogueTurns } from '../engine/duetDialogueEngine';
import { summarizeDialogueReactions } from '../engine/dialogueReactionEngine';

interface StudioViewProps {
  character: CharacterConfig;
  reaction: ReactionType;
  onSelectReaction: (reaction: ReactionType) => void;
  initialProjectToLoad?: ProjectRecord | null;
  onClearInitialProject?: () => void;
  initialUploadedAudio?: File | null;
  onClearInitialUploadedAudio?: () => void;
  initialPartnerCharacter?: CharacterConfig | null;
  onClearInitialPartner?: () => void;
  onSelectCharacter: (char: CharacterConfig) => void;
  onProjectSaved: (project: ProjectRecord) => void;
  onVideoExported: (project: ProjectRecord) => void;
  onVideoDownloaded: (projectId: string) => void;
  userUid: string | null;
  userDisplayName?: string;
  maxRecordingSec: number;
  wallet?: CreditWalletState | null;
  onWalletUpdated?: (wallet: CreditWalletState) => void;
  onOpenPlans?: () => void;
  onSubmitFeedback: (payload: FeedbackSubmitPayload) => Promise<void> | void;
  onOpenFeedbackPage: () => void;
  customModels?: CustomRigModel[];
  remoteModels?: CharacterConfig[];
  onSaveCustomModel?: (model: CustomRigModel) => Promise<void> | void;
  onDeleteCustomModel?: (modelId: string) => void;
  scenePresets?: ScenePresetRecord[];
  initialPresetToLoad?: ScenePresetRecord | null;
  onClearInitialPreset?: () => void;
  onSaveScenePreset?: (preset: ScenePresetRecord) => Promise<void> | void;
  onDeleteScenePreset?: (presetId: string) => void;
  initialOpenSection?: 'tts' | 'voice' | null;
  onClearInitialOpenSection?: () => void;
}

function formatTimer(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const StudioView: React.FC<StudioViewProps> = ({
  character,
  reaction,
  onSelectReaction,
  initialProjectToLoad,
  onClearInitialProject,
  initialUploadedAudio,
  onClearInitialUploadedAudio,
  initialPartnerCharacter,
  onClearInitialPartner,
  onSelectCharacter,
  onProjectSaved,
  onVideoExported,
  onVideoDownloaded,
  userUid,
  userDisplayName = '',
  maxRecordingSec,
  wallet = null,
  onWalletUpdated,
  onOpenPlans,
  onSubmitFeedback,
  onOpenFeedbackPage,
  customModels = [],
  remoteModels = [],
  onSaveCustomModel,
  onDeleteCustomModel,
  scenePresets = [],
  initialPresetToLoad = null,
  onClearInitialPreset,
  onSaveScenePreset,
  onDeleteScenePreset,
  initialOpenSection = null,
  onClearInitialOpenSection,
}) => {
  const isPaidUser = isSubscriptionActive(wallet);
  const hasActiveSubscription = isPaidUser;
  const [subscriptionNotice, setSubscriptionNotice] = useState<string | null>(null);
  const [studioSpeciesFilter, setStudioSpeciesFilter] = useState<'all' | 'animal' | 'human'>('all');
  const [modelPickerSlot, setModelPickerSlot] = useState<'primary' | 'partner' | null>(null);
  const [imageTo3dSlot, setImageTo3dSlot] = useState<'primary' | 'partner' | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerSpecies, setPickerSpecies] = useState<'all' | 'animal' | 'human'>('all');
  const [showPostExportFeedback, setShowPostExportFeedback] = useState(false);
  const [exportFeedbackContext, setExportFeedbackContext] =
    useState<ExportFeedbackContext | null>(null);

  const allAvailableCharacters = React.useMemo(
    () => [...customModels.map(customRigToCharacterConfig), ...CHARACTERS, ...remoteModels],
    [customModels, remoteModels]
  );
  // Recording state
  const recorderRef = useRef<VoiceRecorderSession | null>(null);
  const [recState, setRecState] = useState<'idle' | 'recording' | 'paused' | 'ready'>('idle');
  const [recSeconds, setRecSeconds] = useState(0);
  const [liveMicLevel, setLiveMicLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const [isAnalyzingAudio, setIsAnalyzingAudio] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [activeAudioSource, setActiveAudioSource] = useState<'tts' | 'recording' | 'upload' | null>(null);
  const [isDraggingAudio, setIsDraggingAudio] = useState(false);
  const pendingAutoPlayRef = useRef(false);

  // Audio & lip-sync state (keep raw original voice alongside active Voice FX buffer)
  const [projectId, setProjectId] = useState<string>(() => `clip-${Date.now()}`);
  const [projectTitle, setProjectTitle] = useState<string>(`${character.name} Reaction`);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [rawAudioBlob, setRawAudioBlob] = useState<Blob | null>(null);
  const [rawAudioBuffer, setRawAudioBuffer] = useState<AudioBuffer | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioBuffer, setAudioBuffer] = useState<AudioBuffer | null>(null);
  const [durationSec, setDurationSec] = useState<number>(0);
  const [visemeTimeline, setVisemeTimeline] = useState<VisemeFrame[]>([]);

  // Synchronized Playback state & sub-frame clock interpolation for 60fps lip-sync
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const clockSyncRef = useRef<{ audioTime: number; perfMs: number }>({ audioTime: 0, perfMs: 0 });
  const musicCtxRef = useRef<AudioContext | null>(null);
  const musicSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackTime, setPlaybackTime] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);

  // Customization, Action Director, Camera Shots, 3D Props, 2-Character Duet, Viral Overlays, Wardrobe, Pro VFX, Channel Branding & Scene Presets
  type StudioStep = 'cast' | 'voice' | 'style' | 'export' | 'pro';
  const [studioStep, setStudioStep] = useState<StudioStep>('voice');
  const [castSubTab, setCastSubTab] = useState<'models' | 'look'>('models');
  const [voiceSubTab, setVoiceSubTab] = useState<'tts' | 'record' | 'fx'>('tts');
  const [styleSubTab, setStyleSubTab] = useState<'quick' | 'action' | 'scene'>('quick');
  const [exportSubTab, setExportSubTab] = useState<'video' | 'captions'>('video');

  const [activeTab, setActiveTab] = useState<
    'export' | 'look' | 'director' | 'background' | 'subtitles' | 'audio'
  >('export');

  const selectStudioStep = useCallback(
    (step: StudioStep) => {
      setStudioStep(step);
      if (step === 'cast' && castSubTab === 'look') setActiveTab('look');
      else if (step === 'voice' && voiceSubTab === 'fx') setActiveTab('audio');
      else if (step === 'style' && styleSubTab === 'scene') setActiveTab('background');
      else if (step === 'export') setActiveTab(exportSubTab === 'captions' ? 'subtitles' : 'export');
      else if (step === 'pro') setActiveTab('director');
    },
    [castSubTab, voiceSubTab, styleSubTab, exportSubTab]
  );

  type StudioSectionKey =
    | 'models'
    | 'templates'
    | 'action'
    | 'props'
    | 'reaction'
    | 'voice'
    | 'tts'
    | 'tools';

  const stageWrapperRef = useRef<HTMLDivElement | null>(null);
  const [mobileStagePinned, setMobileStagePinned] = useState(false);
  const [mobileStageExpanded, setMobileStageExpanded] = useState(false);
  const [openSections, setOpenSections] = useState<Record<StudioSectionKey, boolean>>({
    models: true,
    templates: true,
    action: true,
    props: true,
    reaction: true,
    voice: true,
    tts: true,
    tools: true,
  });
  const toggleSection = useCallback((key: StudioSectionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);
  useEffect(() => {
    if (!initialOpenSection) return;
    setStudioStep('voice');
    if (initialOpenSection === 'voice') {
      setVoiceSubTab('record');
    } else {
      setVoiceSubTab('tts');
    }
    setOpenSections((prev) => ({ ...prev, [initialOpenSection]: true }));
    onClearInitialOpenSection?.();
    const targetId = initialOpenSection === 'tts' ? 'studio-tts-section' : 'studio-record-section';
    const timer = window.setTimeout(() => {
      document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 220);
    return () => window.clearTimeout(timer);
  }, [initialOpenSection, onClearInitialOpenSection]);
  const revealMobilePreviewIfNeeded = useCallback(() => {
    if (typeof window === 'undefined' || window.innerWidth >= 1024) return;
    if (!mobileStagePinned) {
      stageWrapperRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [mobileStagePinned]);
  const [action, setAction] = useState<ActionType>('stand');
  const [talkingMotionIntensity, setTalkingMotionIntensity] = useState<TalkingMotionIntensity>(() => {
    try {
      const saved = window.localStorage.getItem('talk3d:talking-motion-intensity-v1');
      if (saved === 'auto' || saved === 'normal' || saved === 'expressive' || saved === 'off') {
        return saved;
      }
    } catch {
      // Ignore storage access errors
    }
    return 'auto';
  });
  useEffect(() => {
    try {
      window.localStorage.setItem('talk3d:talking-motion-intensity-v1', talkingMotionIntensity);
    } catch {
      // Ignore storage access errors
    }
  }, [talkingMotionIntensity]);
  const [autoDialogueReactions, setAutoDialogueReactions] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('talk3d:auto-dialogue-reactions-v1');
      if (saved === '0' || saved === 'false') return false;
    } catch {
      // Ignore storage access errors
    }
    return true;
  });
  useEffect(() => {
    try {
      window.localStorage.setItem('talk3d:auto-dialogue-reactions-v1', autoDialogueReactions ? 'true' : 'false');
    } catch {
      // Ignore storage access errors
    }
  }, [autoDialogueReactions]);
  const [manualReactionOverride, setManualReactionOverride] = useState(false);
  const [prop, setProp] = useState<PropType>('none');
  const [cameraShot, setCameraShot] = useState<CameraShotType>('medium');
  const [cameraBehaviorMode, setCameraBehaviorMode] = useState<CameraBehaviorMode>(() => {
    try {
      const savedMode = window.localStorage.getItem('talk3d:camera-mode-v1');
      if (savedMode === 'smooth-auto' || savedMode === 'podcast-cut' || savedMode === 'static') {
        return savedMode;
      }
      const savedLegacy = window.localStorage.getItem('talk3d:auto-camera-movement-v1');
      if (savedLegacy === '0' || savedLegacy === 'false') return 'static';
    } catch {
      // Ignore storage access errors
    }
    return 'smooth-auto';
  });
  const autoCameraMovement = cameraBehaviorMode !== 'static';
  useEffect(() => {
    try {
      window.localStorage.setItem('talk3d:camera-mode-v1', cameraBehaviorMode);
      window.localStorage.setItem('talk3d:auto-camera-movement-v1', autoCameraMovement ? 'true' : 'false');
    } catch {
      // Ignore storage access errors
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

  const [fitFramePreview, setFitFramePreview] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('talk3d:fit-frame-preview-v1') === 'true';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem('talk3d:fit-frame-preview-v1', fitFramePreview ? 'true' : 'false');
    } catch {
      // Ignore storage errors
    }
  }, [fitFramePreview]);

  const [recentExports, setRecentExports] = useState<RecentExportItem[]>(() => {
    try {
      const raw = window.localStorage.getItem('talk3d:recent-exports-v1');
      const parsed = raw ? (JSON.parse(raw) as RecentExportItem[]) : [];
      return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
    } catch {
      return [];
    }
  });
  const liveAmbienceRef = useRef<ReturnType<typeof createLiveSceneAmbienceController> | null>(null);
  const [timelineCues, setTimelineCues] = useState<TimelineCue[]>([]);
  const [duet, setDuet] = useState<DuetConfig>({
    enabled: false,
    partnerCharacterId: 'kitty-cat',
    partnerReaction: 'laughing',
    partnerAction: 'stand',
    partnerProp: 'none',
    speakerMode: 'auto-alternate',
    turnIntervalSec: 2.8,
  });
  const [editingSlot, setEditingSlot] = useState<'primary' | 'partner'>('primary');
  const [duetAudioMode, setDuetAudioMode] = useState<'separate' | 'single'>('separate');
  const [dialogueTurns, setDialogueTurns] = useState<DuetDialogueTurn[]>([]);
  const [recordingForSpeaker, setRecordingForSpeaker] = useState<'left' | 'right' | null>(null);
  const recordingForSpeakerRef = useRef<'left' | 'right' | null>(null);
  const [isStitchingDialogue, setIsStitchingDialogue] = useState(false);
  const [viralOverlay, setViralOverlay] = useState<ViralOverlayConfig>({
    mode: 'none',
    headline: 'BREAKING NEWS · ताज़ा ख़बर: आज की सबसे बड़ी कॉमेडी रिपोर्ट LIVE!',
    subline: 'LIVE 24×7',
  });
  const [introCard, setIntroCard] = useState<IntroCardConfig>(() => {
    const fallback: IntroCardConfig = {
      enabled: false,
      title: 'रुको! ये देखो',
      subtitle: 'Subscribe for more',
      durationSec: 1.6,
    };
    try {
      const raw = window.localStorage.getItem('talk3d:intro-card-v1');
      if (!raw) return fallback;
      const parsed = JSON.parse(raw) as Partial<IntroCardConfig>;
      return {
        enabled: Boolean(parsed.enabled),
        title: typeof parsed.title === 'string' ? parsed.title.slice(0, 60) : fallback.title,
        subtitle: typeof parsed.subtitle === 'string' ? parsed.subtitle.slice(0, 60) : fallback.subtitle,
        durationSec:
          typeof parsed.durationSec === 'number' && parsed.durationSec >= 0.8 && parsed.durationSec <= 4
            ? parsed.durationSec
            : fallback.durationSec,
      };
    } catch {
      return fallback;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem('talk3d:intro-card-v1', JSON.stringify(introCard));
    } catch {
      // Ignore storage quota errors
    }
  }, [introCard]);
  const [copiedScriptId, setCopiedScriptId] = useState<string | null>(null);
  const [sfxEvents, setSfxEvents] = useState<SfxEvent[]>([]);
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);
  const [suggestedScript, setSuggestedScript] = useState<string | null>(null);
  const firedSfxIdsRef = useRef<Set<string>>(new Set());
  const sfxEventsRef = useRef<SfxEvent[]>([]);
  sfxEventsRef.current = sfxEvents;

  // #2 Custom Channel Branding & Free/Paid Watermark
  const [channelBranding, setChannelBranding] = useState<ChannelBrandingConfig>(() =>
    loadChannelBranding()
  );
  useEffect(() => {
    saveChannelBranding(channelBranding);
  }, [channelBranding]);

  // #3 Pro Video Effects (Color Filter, Particle VFX, Camera Shake, Punch Zoom)
  const [cameraFx, setCameraFx] = useState<CameraFxConfig>({
    colorFilter: 'none',
    particleEffect: 'none',
    cameraShake: false,
    punchZoom: false,
  });

  // #4 1-Click HD Thumbnail / Poster Maker
  const [posterConfig, setPosterConfig] = useState<ThumbnailOverlayConfig>({
    aspectRatio: '16:9',
    headline: '',
    badgeText: '',
    showCharacterName: true,
  });
  const [isGeneratingPoster, setIsGeneratingPoster] = useState(false);
  const [posterNotice, setPosterNotice] = useState<string | null>(null);

  // #5 Live Wardrobe & Appearance Customizer per character (synced with Character Customizer Studio)
  const [appearanceByCharId, setAppearanceByCharId] = useState<
    Record<string, CharacterAppearanceOverride>
  >(() => loadSavedAppearanceOverrides());

  useEffect(() => {
    const fresh = loadSavedAppearanceOverrides();
    if (character.appearanceOverride && Object.keys(character.appearanceOverride).length > 0) {
      fresh[character.id] = {
        ...(fresh[character.id] ?? {}),
        ...character.appearanceOverride,
      };
    }
    setAppearanceByCharId(fresh);
  }, [character.id, character.appearanceOverride]);

  // #6 Cloud Save & "My Scene Presets"
  const [presetNameInput, setPresetNameInput] = useState('');
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetNotice, setPresetNotice] = useState<string | null>(null);

  const [backgroundId, setBackgroundId] = useState<string>('cartoon-studio');
  const [customBackground, setCustomBackground] = useState<CustomBackgroundConfig | null>(null);
  const [customBgError, setCustomBgError] = useState<string | null>(null);
  const [voiceEffect, setVoiceEffect] = useState<VoiceEffectType>('original');
  const [isApplyingVoiceFx, setIsApplyingVoiceFx] = useState(false);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(APP_CONFIG.DEFAULT_ASPECT_RATIO);
  const [exportQuality, setExportQuality] = useState<ExportQuality>('720p');
  const [renderQuality, setRenderQuality] = useState<RenderQualityMode>('auto');
  const [musicMood, setMusicMood] = useState<MusicMood>('none');
  const [customGlbUrl, setCustomGlbUrl] = useState<string | undefined>(undefined);
  const activeRigRootRef = useRef<THREE.Group | null>(null);

  // Subtitles state (Reels Karaoke mode default!)
  const [subtitles, setSubtitles] = useState<SubtitleSegment[]>([]);
  const [subtitleSettings, setSubtitleSettings] = useState<SubtitleSettings>({
    enabled: false,
    language: 'auto',
    color: '#FFFFFF',
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    fontSize: 'md',
    position: 'bottom',
    style: 'karaoke',
  });
  const [transcribing, setTranscribing] = useState(false);
  const [transcribeError, setTranscribeError] = useState<string | null>(null);

  // Video Export state
  const exportAbortRef = useRef<AbortController | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStage, setExportStage] = useState('');
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportedVideo, setExportedVideo] = useState<VideoExportResult | null>(null);
  const [exportedVideoUrl, setExportedVideoUrl] = useState<string | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  const selectedBackground = getBackgroundById(backgroundId);
  const primaryAppearanceOverride = appearanceByCharId[character.id] ?? null;
  const effectivePrimaryCharacter = React.useMemo(
    () => applyAppearanceOverride(character, primaryAppearanceOverride),
    [character, primaryAppearanceOverride]
  );
  const partnerAppearanceOverride = appearanceByCharId[duet.partnerCharacterId] ?? null;
  const partnerCharacter = getCharacterById(duet.partnerCharacterId);
  const isEditingPartner = duet.enabled && editingSlot === 'partner';
  const controlledAction = isEditingPartner ? duet.partnerAction : action;
  const controlledProp = isEditingPartner ? duet.partnerProp : prop;
  const controlledReaction = isEditingPartner ? duet.partnerReaction : reaction;
  const wardrobeTargetChar = isEditingPartner
    ? applyAppearanceOverride(partnerCharacter, partnerAppearanceOverride)
    : effectivePrimaryCharacter;
  const wardrobeTargetOverride = appearanceByCharId[wardrobeTargetChar.id] ?? {};

  // Keep refs of active object URLs so unmount cleanup never leaks blobs due to stale closures
  const audioUrlRef = useRef<string | null>(null);
  const exportedVideoUrlRef = useRef<string | null>(null);
  const customGlbUrlRef = useRef<string | undefined>(undefined);
  const customBgUrlRef = useRef<string | null>(null);
  audioUrlRef.current = audioUrl;
  exportedVideoUrlRef.current = exportedVideoUrl;
  customGlbUrlRef.current = customGlbUrl;
  customBgUrlRef.current = customBackground?.url ?? null;

  // Cleanup object URLs, recorder & in-flight video export on unmount
  useEffect(() => {
    return () => {
      exportAbortRef.current?.abort();
      recorderRef.current?.discard();
      stopMusicPreview();
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
      if (exportedVideoUrlRef.current) URL.revokeObjectURL(exportedVideoUrlRef.current);
      if (customGlbUrlRef.current) URL.revokeObjectURL(customGlbUrlRef.current);
      if (customBgUrlRef.current) URL.revokeObjectURL(customBgUrlRef.current);
    };
  }, []);

  // Sync default title when character changes and no custom title was typed
  useEffect(() => {
    setProjectTitle((prev) => {
      if (!prev || prev.endsWith(' Reaction')) {
        return `${character.name} Reaction`;
      }
      return prev;
    });
  }, [character.name]);

  // Re-analyze 60fps formant viseme timeline whenever audioBuffer or subtitles change
  useEffect(() => {
    if (!audioBuffer) {
      setVisemeTimeline([]);
      return;
    }
    const timeline = analyzeAudioBufferToVisemeTimeline(audioBuffer, subtitles, DEFAULT_LIPSYNC_FPS);
    setVisemeTimeline(timeline);
  }, [audioBuffer, subtitles]);

  // Load saved project if user clicked "Open in Studio" from Dashboard
  useEffect(() => {
    if (!initialProjectToLoad) return;
    let cancelled = false;
    const loadSaved = async () => {
      setProjectId(initialProjectToLoad.id);
      setProjectTitle(initialProjectToLoad.title);
      setBackgroundId(initialProjectToLoad.backgroundId || 'cartoon-studio');
      setAspectRatio(initialProjectToLoad.aspectRatio || '9:16');

      const savedAudio = await loadMediaBlob(initialProjectToLoad.id, 'audio');
      if (cancelled) return;
      if (savedAudio) {
        await ingestAudioBlob(savedAudio, initialProjectToLoad.durationSec, initialProjectToLoad.transcript, false);
      }
      const savedVideo = await loadMediaBlob(initialProjectToLoad.id, 'video');
      if (!cancelled && savedVideo) {
        const vUrl = URL.createObjectURL(savedVideo);
        setExportedVideoUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return vUrl;
        });
        setExportedVideo({
          blob: savedVideo,
          mimeType: savedVideo.type || 'video/mp4',
          extension: savedVideo.type?.includes('webm') ? 'webm' : 'mp4',
          width: 720,
          height: 1280,
          durationSec: initialProjectToLoad.durationSec,
          pipeline: savedVideo.type?.includes('webm') ? 'mediarecorder-webm' : 'webcodecs-mp4',
        });
      }
      onClearInitialProject?.();
    };
    void loadSaved();
    return () => {
      cancelled = true;
    };
  }, [initialProjectToLoad]);

  // Process audio file uploaded directly from the Home screen with automatic lip-sync
  useEffect(() => {
    if (!initialUploadedAudio) return;
    const file = initialUploadedAudio;
    onClearInitialUploadedAudio?.();
    void processUploadedAudioFile(file);
  }, [initialUploadedAudio]);

  // Enable 2-Model Duet Mode immediately when user clicks "+ Duet" on a character card from Home
  useEffect(() => {
    if (!initialPartnerCharacter) return;
    const partner = initialPartnerCharacter;
    setDuet((prev) => ({
      ...prev,
      enabled: true,
      partnerCharacterId: partner.id,
      partnerReaction: partner.defaultReaction ?? partner.emotion,
    }));
    setEditingSlot('partner');
    onClearInitialPartner?.();
  }, [initialPartnerCharacter]);

  const applyScenePresetRecord = useCallback(
    (preset: ScenePresetRecord) => {
      const char = getCharacterById(preset.characterId);
      setCustomGlbUrl(undefined);
      onSelectCharacter(char);
      onSelectReaction(preset.reaction);
      setAction(preset.action);
      setProp(preset.prop);
      setCameraShot(preset.cameraShot);
      setBackgroundId(preset.backgroundId || 'cartoon-studio');
      setMusicMood(preset.musicMood || 'none');
      if (preset.cameraFx) {
        setCameraFx(preset.cameraFx);
      }
      if (preset.viralOverlay) {
        setViralOverlay((prev) => ({ ...prev, ...preset.viralOverlay }));
      }
      if (preset.appearanceOverride) {
        setAppearanceByCharId((prev) => ({
          ...prev,
          [char.id]: preset.appearanceOverride!,
        }));
      }
      setDuet((prev) => ({
        ...prev,
        enabled: Boolean(preset.duetEnabled),
        partnerCharacterId: preset.partnerCharacterId || prev.partnerCharacterId,
      }));
      if (preset.voiceEffect && preset.voiceEffect !== voiceEffect) {
        void handleSelectVoiceEffect(preset.voiceEffect);
      }
      setPresetNotice(`Loaded preset "${preset.name}".`);
    },
    [onSelectCharacter, onSelectReaction, voiceEffect]
  );

  // Load saved Scene Preset when opened from Dashboard
  useEffect(() => {
    if (!initialPresetToLoad) return;
    applyScenePresetRecord(initialPresetToLoad);
    onClearInitialPreset?.();
  }, [initialPresetToLoad, applyScenePresetRecord, onClearInitialPreset]);

  // Automatically start synchronized lip-sync playback right after audio upload finishes decoding
  useEffect(() => {
    if (!audioUrl || !pendingAutoPlayRef.current || visemeTimeline.length === 0) return;
    pendingAutoPlayRef.current = false;
    const audio = audioElRef.current;
    if (!audio) return;
    audio.currentTime = 0;
    setPlaybackTime(0);
    audio
      .play()
      .then(() => {
        setIsPlaying(true);
        void startMusicPreview(0);
      })
      .catch(() => {
        // Browser autoplay policy fallback: timeline is already synced and ready on one tap
        setIsPlaying(false);
      });
  }, [audioUrl, visemeTimeline]);

  // Audio playback event sync
  useEffect(() => {
    const audio = audioElRef.current;
    if (!audio) return;
    audio.volume = isMuted ? 0 : volume;
  }, [volume, isMuted]);

  useEffect(() => {
    if (!isPlaying) return;
    firedSfxIdsRef.current.clear();
    let raf = 0;
    const syncTime = () => {
      const audio = audioElRef.current;
      if (audio) {
        const curT = audio.currentTime;
        setPlaybackTime(curT);

        // Fire scheduled viral Meme SFX live at their exact timeline seconds!
        if (!isMuted && sfxEventsRef.current.length > 0) {
          for (const ev of sfxEventsRef.current) {
            if (
              !firedSfxIdsRef.current.has(ev.id) &&
              curT >= ev.timeSec &&
              curT <= ev.timeSec + 0.25
            ) {
              firedSfxIdsRef.current.add(ev.id);
              playMemeSfxLive(ev.sfx, volume * 0.75);
            }
          }
        }

        if (audio.ended || audio.paused) {
          setIsPlaying(false);
          stopMusicPreview();
          return;
        }
      }
      raf = requestAnimationFrame(syncTime);
    };
    raf = requestAnimationFrame(syncTime);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, isMuted, volume]);

  // Sync procedural scene ambience bed during live preview playback
  useEffect(() => {
    if (!liveAmbienceRef.current) {
      liveAmbienceRef.current = createLiveSceneAmbienceController();
    }
    const ctrl = liveAmbienceRef.current;
    if (isPlaying && sceneAmbienceEnabled && !isMuted && hasSceneAmbience(backgroundId)) {
      ctrl.start(backgroundId, Math.max(0.25, volume * 0.85));
    } else {
      ctrl.stop();
    }
  }, [isPlaying, sceneAmbienceEnabled, isMuted, backgroundId, volume]);

  useEffect(() => {
    return () => {
      liveAmbienceRef.current?.dispose();
      liveAmbienceRef.current = null;
    };
  }, []);

  const stopMusicPreview = () => {
    try {
      musicSourceRef.current?.stop();
    } catch {
      // Already stopped
    }
    musicSourceRef.current = null;
    if (musicCtxRef.current) {
      musicCtxRef.current.close().catch(() => {});
      musicCtxRef.current = null;
    }
  };

  const startMusicPreview = async (offsetSec: number) => {
    stopMusicPreview();
    if (musicMood === 'none' || durationSec <= 0.1) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      musicCtxRef.current = ctx;
      const track = await renderProceduralMusicTrack(musicMood, durationSec, ctx.sampleRate);
      if (!track || musicCtxRef.current !== ctx) return;
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      gain.gain.value = isMuted ? 0 : volume * 0.75;
      src.buffer = track;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start(0, Math.min(offsetSec, Math.max(0, durationSec - 0.05)));
      musicSourceRef.current = src;
    } catch {
      // Optional background music preview failure shouldn't block voice playback
    }
  };

  // High-precision 60fps audio clock: smoothly interpolates sub-frames between HTMLAudioElement updates
  const getPlaybackTimeSec = useCallback(() => {
    const audio = audioElRef.current;
    if (!audio) return 0;
    const rawTime = audio.currentTime || 0;
    if (audio.paused || audio.ended) {
      clockSyncRef.current = { audioTime: rawTime, perfMs: performance.now() };
      return rawTime;
    }
    const now = performance.now();
    const prev = clockSyncRef.current;
    if (Math.abs(rawTime - prev.audioTime) > 0.0005 || now - prev.perfMs > 120) {
      clockSyncRef.current = { audioTime: rawTime, perfMs: now };
      return rawTime;
    }
    const extrap = rawTime + Math.min(0.055, Math.max(0, (now - prev.perfMs) / 1000));
    return Number.isFinite(audio.duration) ? Math.min(audio.duration, extrap) : extrap;
  }, []);

  const ingestAudioBlob = async (
    blob: Blob,
    fallbackDuration: number,
    liveTranscript: string,
    persistProject: boolean,
    options?: { autoPlayLipSync?: boolean; sourceFileName?: string }
  ) => {
    setMicError(null);
    setTranscribeError(null);
    setExportError(null);
    setIsAnalyzingAudio(true);

    try {
      const decoded = await decodeAudioBlob(blob);
      const effectiveBuffer =
        voiceEffect === 'original'
          ? decoded
          : await applyVoiceEffectToBuffer(decoded, voiceEffect);
      const effectiveBlob =
        voiceEffect === 'original' ? blob : audioBufferToWavBlob(effectiveBuffer);
      const exactDur = effectiveBuffer.duration || decoded.duration || fallbackDuration;

      const cleanFileTitle = options?.sourceFileName
        ? options.sourceFileName.replace(/\.[^/.]+$/, '').slice(0, 80)
        : '';

      if (options?.sourceFileName) {
        setUploadedFileName(options.sourceFileName);
        if (cleanFileTitle) {
          setProjectTitle(cleanFileTitle);
        }
      } else {
        setUploadedFileName(null);
      }

      const initialSubtitles = liveTranscript.trim()
        ? buildSegmentsFromLiveTranscript(liveTranscript, exactDur)
        : [];
      const computedTimeline = analyzeAudioBufferToVisemeTimeline(
        effectiveBuffer,
        initialSubtitles,
        DEFAULT_LIPSYNC_FPS
      );

      const nextUrl = URL.createObjectURL(effectiveBlob);
      if (options?.autoPlayLipSync) {
        pendingAutoPlayRef.current = true;
      }
      setAudioUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setRawAudioBlob(blob);
      setRawAudioBuffer(decoded);
      setAudioBlob(effectiveBlob);
      setAudioBuffer(effectiveBuffer);
      setVisemeTimeline(computedTimeline);
      setDurationSec(exactDur);
      setRecSeconds(exactDur);
      setPlaybackTime(0);
      setIsPlaying(false);
      setRecState('ready');

      // Clear previous exported video since audio changed
      setExportedVideo(null);
      setExportedVideoUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });

      const newProjectId = `clip-${Date.now()}`;
      if (persistProject) {
        setProjectId(newProjectId);
      }

      if (initialSubtitles.length > 0) {
        setSubtitles(initialSubtitles);
        setSubtitleSettings((s) => ({ ...s, enabled: true }));
      } else {
        setSubtitles([]);
      }

      if (persistProject) {
        await saveMediaBlob(newProjectId, 'audio', blob);
        const record: ProjectRecord = {
          id: newProjectId,
          ownerId: userUid || 'guest',
          title: cleanFileTitle || projectTitle.trim() || `${character.name} Reaction`,
          characterId: character.id,
          emotion: getBaseEmotionForReaction(reaction),
          durationSec: Number(exactDur.toFixed(2)),
          aspectRatio,
          backgroundId,
          transcript: liveTranscript.trim(),
          format: 'audio',
          exported: false,
          downloaded: false,
          createdAtMs: Date.now(),
          updatedAtMs: Date.now(),
          hasLocalAudio: true,
          hasLocalVideo: false,
        };
        onProjectSaved(record);
      }
    } finally {
      setIsAnalyzingAudio(false);
    }
  };

  // Rebuild unified master audio + exact speaker spans whenever Separate 2-Model Dialogue turns change
  const rebuildMasterFromDialogueTurns = async (
    nextTurns: DuetDialogueTurn[],
    autoPlay = false
  ) => {
    handleStopPlayback();
    setDialogueTurns(nextTurns);

    if (nextTurns.length === 0) {
      setDuet((prev) => ({ ...prev, dialogueSpans: undefined }));
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      if (exportedVideoUrl) URL.revokeObjectURL(exportedVideoUrl);
      setAudioUrl(null);
      setAudioBlob(null);
      setRawAudioBlob(null);
      setRawAudioBuffer(null);
      setAudioBuffer(null);
      setVisemeTimeline([]);
      setSubtitles([]);
      setDurationSec(0);
      setRecSeconds(0);
      setPlaybackTime(0);
      setExportedVideo(null);
      setExportedVideoUrl(null);
      setRecState('idle');
      return;
    }

    setIsStitchingDialogue(true);
    setMicError(null);
    try {
      const stitched = await stitchDuetDialogueTurns(nextTurns);
      if (!stitched) return;

      // Auto-build synchronized subtitles if any turn has typed/transcribed dialogue text
      const turnSubtitles: SubtitleSegment[] = [];
      stitched.spans.forEach((span, idx) => {
        const turn = nextTurns[idx];
        const text = turn?.transcriptText?.trim();
        if (text) {
          turnSubtitles.push({
            id: `duet-sub-${span.id}`,
            startSec: span.startSec,
            endSec: span.endSec,
            text,
          });
        }
      });

      const computedTimeline = analyzeAudioBufferToVisemeTimeline(
        stitched.buffer,
        turnSubtitles,
        DEFAULT_LIPSYNC_FPS
      );

      const nextUrl = URL.createObjectURL(stitched.wavBlob);
      if (autoPlay) {
        pendingAutoPlayRef.current = true;
      }
      setAudioUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setRawAudioBlob(stitched.wavBlob);
      setRawAudioBuffer(stitched.buffer);
      setAudioBlob(stitched.wavBlob);
      setAudioBuffer(stitched.buffer);
      setVisemeTimeline(computedTimeline);
      setDurationSec(stitched.totalDurationSec);
      setRecSeconds(stitched.totalDurationSec);
      setPlaybackTime(0);
      setIsPlaying(false);
      setRecState('ready');
      setDuet((prev) => ({ ...prev, dialogueSpans: stitched.spans }));

      if (turnSubtitles.length > 0) {
        setSubtitles(turnSubtitles);
        setSubtitleSettings((s) => ({ ...s, enabled: true }));
      }

      setExportedVideo(null);
      setExportedVideoUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    } catch (err) {
      setMicError(
        err instanceof Error ? err.message : 'Could not stitch separate dialogue tracks.'
      );
    } finally {
      setIsStitchingDialogue(false);
    }
  };

  const handleStartDialogueRecording = async (speaker: 'left' | 'right') => {
    recordingForSpeakerRef.current = speaker;
    setRecordingForSpeaker(speaker);
    setEditingSlot(speaker === 'right' ? 'partner' : 'primary');
    await handleStartRecording(true);
  };

  const handleUploadDialogueAudio = async (speaker: 'left' | 'right', file: File) => {
    handleStopPlayback();
    setMicError(null);
    setIsStitchingDialogue(true);
    try {
      const decoded = await decodeAudioBlob(file);
      const cleanName = file.name.replace(/\.[^.]+$/, '').slice(0, 32);
      const newTurn: DuetDialogueTurn = {
        id: `turn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        speaker,
        rawBlob: file,
        rawBuffer: decoded,
        voiceEffect: 'original',
        durationSec: decoded.duration,
        label: cleanName || (speaker === 'left' ? character.name : partnerCharacter.name),
      };
      await rebuildMasterFromDialogueTurns([...dialogueTurns, newTurn], false);
    } catch {
      setMicError('Could not decode that audio file. Please upload a valid MP3, WAV, M4A, or WebM file.');
      setIsStitchingDialogue(false);
    }
  };

  const handleUpdateDialogueTurn = async (
    id: string,
    patch: Partial<Pick<DuetDialogueTurn, 'speaker' | 'voiceEffect' | 'transcriptText'>>
  ) => {
    const nextTurns = dialogueTurns.map((t) => (t.id === id ? { ...t, ...patch } : t));
    if (patch.speaker !== undefined || patch.voiceEffect !== undefined) {
      await rebuildMasterFromDialogueTurns(nextTurns, false);
    } else {
      // Text-only edit updates subtitles immediately without expensive audio re-stitch
      setDialogueTurns(nextTurns);
      const spans = duet.dialogueSpans ?? [];
      const nextSubs: SubtitleSegment[] = [];
      nextTurns.forEach((turn, idx) => {
        const text = turn.transcriptText?.trim();
        const span = spans[idx];
        if (text && span) {
          nextSubs.push({
            id: `duet-sub-${turn.id}`,
            startSec: span.startSec,
            endSec: span.endSec,
            text,
          });
        }
      });
      if (nextSubs.length > 0) {
        setSubtitles(nextSubs);
        setSubtitleSettings((s) => ({ ...s, enabled: true }));
      }
    }
  };

  const handleMoveDialogueTurn = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= dialogueTurns.length) return;
    const nextTurns = [...dialogueTurns];
    const [moved] = nextTurns.splice(index, 1);
    nextTurns.splice(target, 0, moved);
    await rebuildMasterFromDialogueTurns(nextTurns, false);
  };

  const handleRemoveDialogueTurn = async (id: string) => {
    const nextTurns = dialogueTurns.filter((t) => t.id !== id);
    await rebuildMasterFromDialogueTurns(nextTurns, false);
  };

  const handleClearAllDialogueTurns = async () => {
    await rebuildMasterFromDialogueTurns([], false);
  };

  // Start Microphone Recording
  const handleStartRecording = async (preserveDialogueSpeaker = false) => {
    handleStopPlayback();
    setMicError(null);
    if (!preserveDialogueSpeaker) {
      recordingForSpeakerRef.current = null;
      setRecordingForSpeaker(null);
    }
    const session = new VoiceRecorderSession();
    recorderRef.current = session;
    try {
      await session.start(maxRecordingSec, subtitleSettings.language, {
        onLevel: (lvl) => setLiveMicLevel(lvl),
        onDuration: (sec) => setRecSeconds(sec),
        onAutoStop: () => {
          void handleStopRecording();
        },
      });
      setRecState('recording');
    } catch (err) {
      recordingForSpeakerRef.current = null;
      setRecordingForSpeaker(null);
      setMicError(err instanceof Error ? err.message : 'Unable to start recording.');
      setRecState(audioBlob ? 'ready' : 'idle');
    }
  };

  const handlePauseRecording = () => {
    recorderRef.current?.pause();
    setRecState('paused');
    setLiveMicLevel(0);
  };

  const handleResumeRecording = () => {
    recorderRef.current?.resume();
    setRecState('recording');
  };

  const handleStopRecording = async () => {
    const session = recorderRef.current;
    if (!session) return;
    const activeTurnSpeaker = recordingForSpeakerRef.current;
    recordingForSpeakerRef.current = null;
    setRecordingForSpeaker(null);
    try {
      const result = await session.stop();
      recorderRef.current = null;
      setLiveMicLevel(0);

      // If user recorded a dedicated separate dialogue turn for Model 1 or Model 2 in Duet Mode!
      if (duet.enabled && duetAudioMode === 'separate' && activeTurnSpeaker) {
        setIsStitchingDialogue(true);
        const decoded = await decodeAudioBlob(result.blob);
        const newTurn: DuetDialogueTurn = {
          id: `turn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          speaker: activeTurnSpeaker,
          rawBlob: result.blob,
          rawBuffer: decoded,
          voiceEffect: 'original',
          durationSec: decoded.duration || result.durationSec,
          label: activeTurnSpeaker === 'left' ? character.name : partnerCharacter.name,
          transcriptText: result.liveTranscript.trim() || undefined,
        };
        await rebuildMasterFromDialogueTurns([...dialogueTurns, newTurn], false);
        return;
      }

      setActiveAudioSource('recording');
      await ingestAudioBlob(result.blob, result.durationSec, result.liveTranscript, true);
    } catch (err) {
      setIsStitchingDialogue(false);
      setMicError(err instanceof Error ? err.message : 'Could not decode recorded audio.');
      setRecState(audioBlob ? 'ready' : 'idle');
    }
  };

  const handleDeleteRecording = () => {
    handleStopPlayback();
    recorderRef.current?.discard();
    recorderRef.current = null;
    recordingForSpeakerRef.current = null;
    setRecordingForSpeaker(null);
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    if (exportedVideoUrl) URL.revokeObjectURL(exportedVideoUrl);
    setAudioUrl(null);
    setAudioBlob(null);
    setRawAudioBlob(null);
    setRawAudioBuffer(null);
    setAudioBuffer(null);
    setVisemeTimeline([]);
    setSubtitles([]);
    setDialogueTurns([]);
    setDuet((prev) => ({ ...prev, dialogueSpans: undefined }));
    setDurationSec(0);
    setRecSeconds(0);
    setPlaybackTime(0);
    setExportedVideo(null);
    setExportedVideoUrl(null);
    setUploadedFileName(null);
    setActiveAudioSource(null);
    setRecState('idle');
    setMicError(null);
  };

  // Apply Voice Changer FX (Original, Cute Kid, Cartoon, Chipmunk, Deep Bass) & auto re-sync 60fps lip-sync
  const handleSelectVoiceEffect = async (nextEffect: VoiceEffectType) => {
    setVoiceEffect(nextEffect);
    if (!rawAudioBuffer || !rawAudioBlob) return;
    handleStopPlayback();
    setIsApplyingVoiceFx(true);
    try {
      const processedBuffer =
        nextEffect === 'original'
          ? rawAudioBuffer
          : await applyVoiceEffectToBuffer(rawAudioBuffer, nextEffect);
      const processedBlob =
        nextEffect === 'original' ? rawAudioBlob : audioBufferToWavBlob(processedBuffer);
      const nextUrl = URL.createObjectURL(processedBlob);
      const nextTimeline = analyzeAudioBufferToVisemeTimeline(
        processedBuffer,
        subtitles,
        DEFAULT_LIPSYNC_FPS
      );

      setAudioUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setAudioBlob(processedBlob);
      setAudioBuffer(processedBuffer);
      setDurationSec(processedBuffer.duration);
      setVisemeTimeline(nextTimeline);
      setPlaybackTime(0);
      setExportedVideo(null);
      setExportedVideoUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    } catch {
      setMicError('Could not apply voice effect on this browser.');
    } finally {
      setIsApplyingVoiceFx(false);
    }
  };

  // Custom User Background Image Upload (PNG / JPG / WEBP)
  const handleUploadCustomBackground = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setCustomBgError('Please choose a valid image file (PNG, JPG, WEBP).');
      return;
    }
    setCustomBgError(null);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setCustomBackground((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return {
          url,
          name: file.name,
          image: img,
          fit: prev?.fit ?? 'cover',
          blurPx: prev?.blurPx ?? 0,
          dimOpacity: prev?.dimOpacity ?? 0.12,
        };
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setCustomBgError('Could not load that image. Please try another JPG, PNG, or WEBP photo.');
    };
    img.src = url;
  };

  const handleClearCustomBackground = () => {
    setCustomBackground((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
    setCustomBgError(null);
  };

  // Scene Director Timeline Cues
  const handleAddTimelineCue = () => {
    const t = Number(Math.max(0, playbackTime).toFixed(2));
    const cue: TimelineCue = {
      id: `cue-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timeSec: t,
      action,
      reaction,
      cameraShot,
    };
    setTimelineCues((prev) =>
      [...prev.filter((c) => Math.abs(c.timeSec - t) > 0.12), cue].sort((a, b) => a.timeSec - b.timeSec)
    );
  };

  const handleApplyDirectorPreset = (presetId: 'walk-sit-talk' | 'comedy-zoom' | 'dance-finale') => {
    const dur = Math.max(4, durationSec || 8);
    let nextCues: TimelineCue[] = [];
    if (presetId === 'walk-sit-talk') {
      nextCues = [
        { id: `p1-${Date.now()}`, timeSec: 0, action: 'walk', reaction: 'funny', cameraShot: 'fullbody' },
        { id: `p2-${Date.now()}`, timeSec: Number((dur * 0.28).toFixed(2)), action: 'sit', reaction, cameraShot: 'medium' },
        { id: `p3-${Date.now()}`, timeSec: Number((dur * 0.65).toFixed(2)), action: 'standup', reaction: 'laughing', cameraShot: 'closeup' },
      ];
    } else if (presetId === 'comedy-zoom') {
      nextCues = [
        { id: `c1-${Date.now()}`, timeSec: 0, action: 'stand', reaction: 'funny', cameraShot: 'medium' },
        { id: `c2-${Date.now()}`, timeSec: Number((dur * 0.25).toFixed(2)), action: 'wave', reaction: 'shocked', cameraShot: 'closeup' },
        { id: `c3-${Date.now()}`, timeSec: Number((dur * 0.55).toFixed(2)), action: 'jump', reaction: 'laughing', cameraShot: 'dynamic' },
        { id: `c4-${Date.now()}`, timeSec: Number((dur * 0.78).toFixed(2)), action: 'dance', reaction: 'party', cameraShot: 'fullbody' },
      ];
    } else {
      nextCues = [
        { id: `d1-${Date.now()}`, timeSec: 0, action: 'wave', reaction: 'love', cameraShot: 'medium' },
        { id: `d2-${Date.now()}`, timeSec: Number((dur * 0.25).toFixed(2)), action: 'walk', reaction: 'funny', cameraShot: 'fullbody' },
        { id: `d3-${Date.now()}`, timeSec: Number((dur * 0.52).toFixed(2)), action: 'dance', reaction: 'party', cameraShot: 'dynamic' },
        { id: `d4-${Date.now()}`, timeSec: Number((dur * 0.8).toFixed(2)), action: 'jump', reaction: 'laughing', cameraShot: 'fullbody' },
      ];
    }
    setTimelineCues(nextCues);
    setAction(nextCues[0].action);
    setCameraShot(nextCues[0].cameraShot);
  };

  // Apply 1-Tap Viral Template directly onto WHICHEVER model(s) the user has currently selected!
  const handleApplyViralTemplate = (tpl: ViralTemplatePreset, forcedMode?: 'solo' | 'duet') => {
    setActiveTemplateId(tpl.id);
    setSuggestedScript(tpl.suggestedScript);
    onSelectReaction(tpl.reaction);
    setAction(tpl.action);
    setProp(tpl.prop);
    setCameraShot(tpl.cameraShot);
    handleClearCustomBackground();
    setBackgroundId(tpl.backgroundId);
    setMusicMood(tpl.musicMood);

    const dynamicOverlay: ViralOverlayConfig =
      tpl.overlay.mode === 'breaking-news'
        ? {
            ...tpl.overlay,
            headline: `BREAKING NEWS · ताज़ा ख़बर: ${character.name} की बड़ी लाइव रिपोर्ट!`,
          }
        : tpl.overlay;
    setViralOverlay(dynamicOverlay);
    setSubtitleSettings((prev) => ({ ...prev, style: tpl.subtitleStyle }));

    const shouldUseDuet = forcedMode ? forcedMode === 'duet' : duet.enabled;
    if (shouldUseDuet) {
      const wasAlreadyDuet = duet.enabled;
      // Turn on 2-Model Duet Mode while preserving the user's current Model 1 & Partner!
      setDuet((prev) => {
        const safePartnerId =
          prev.partnerCharacterId && prev.partnerCharacterId !== character.id
            ? prev.partnerCharacterId
            : (CHARACTERS.find((c) => c.id !== character.id)?.id ?? prev.partnerCharacterId);
        return {
          ...prev,
          enabled: true,
          partnerCharacterId: safePartnerId,
          partnerReaction: tpl.duet?.partnerReaction ?? prev.partnerReaction,
          partnerAction: tpl.duet?.partnerAction ?? tpl.action,
          partnerProp: tpl.duet?.partnerProp ?? (tpl.prop === 'news-mic' ? 'none' : tpl.prop),
          speakerMode: tpl.duet?.speakerMode ?? 'auto-alternate',
          turnIntervalSec: tpl.duet?.turnIntervalSec ?? prev.turnIntervalSec,
        };
      });
      setEditingSlot('partner');
      if (!wasAlreadyDuet && tpl.duet?.enabled) {
        setPickerSearch('');
        setPickerSpecies('all');
        setModelPickerSlot('partner');
      }
    } else {
      // Stay cleanly in Solo mode (single centered chair/mic/mug!) even for Podcast / Coffee / Dhaba / Office templates!
      setDuet((prev) => ({ ...prev, enabled: false }));
      setEditingSlot('primary');
    }
    setProjectTitle(`${character.name} · ${tpl.title}${shouldUseDuet ? '' : ' (Solo)'}`);
  };

  const openModelPicker = (slot: 'primary' | 'partner') => {
    setPickerSearch('');
    setPickerSpecies('all');
    setModelPickerSlot(slot);
  };

  const handleSelectModelFromPicker = (chosen: CharacterConfig) => {
    if (modelPickerSlot === 'partner') {
      setDuet((prev) => ({
        ...prev,
        enabled: true,
        partnerCharacterId: chosen.id,
        partnerReaction: chosen.defaultReaction ?? chosen.emotion,
      }));
      setEditingSlot('partner');
    } else if (modelPickerSlot === 'primary') {
      setCustomGlbUrl(undefined);
      onSelectCharacter(chosen);
      setEditingSlot('primary');
    }
    setModelPickerSlot(null);
  };

  // Open the full 20-Model Visual Picker so the user picks ANY favorite 2nd model for Duet!
  const handleAddSecondModel = () => {
    openModelPicker('partner');
  };

  // Swap Model 1 (Left) <-> Model 2 (Right) with all their actions, reactions & props!
  const handleSwapModels = () => {
    if (!duet.enabled) return;
    const prevPrimaryChar = character;
    const prevPrimaryReaction = reaction;
    const prevPrimaryAction = action;
    const prevPrimaryProp = prop;

    setCustomGlbUrl(undefined);
    onSelectCharacter(partnerCharacter);
    onSelectReaction(duet.partnerReaction);
    setAction(duet.partnerAction);
    setProp(duet.partnerProp);

    setDuet((prev) => ({
      ...prev,
      partnerCharacterId: prevPrimaryChar.id,
      partnerReaction: prevPrimaryReaction,
      partnerAction: prevPrimaryAction,
      partnerProp: prevPrimaryProp,
    }));
  };

  // Play viral Meme SFX live immediately & optionally stamp onto audio timeline for video export
  const handleTriggerMemeSfx = (sfx: MemeSfxType, stampToTimeline: boolean) => {
    playMemeSfxLive(sfx, isMuted ? 0.6 : volume * 0.85);
    if (!stampToTimeline) return;
    const t = Number(Math.max(0, playbackTime).toFixed(2));
    const ev: SfxEvent = {
      id: `sfx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timeSec: t,
      sfx,
    };
    setSfxEvents((prev) => [...prev, ev].sort((a, b) => a.timeSec - b.timeSec));
  };

  const processUploadedAudioFile = async (file: File) => {
    handleStopPlayback();
    recorderRef.current?.discard();
    recorderRef.current = null;
    try {
      setActiveAudioSource('upload');
      await ingestAudioBlob(file, 5, '', true, {
        autoPlayLipSync: true,
        sourceFileName: file.name,
      });
    } catch {
      setMicError(
        'Could not decode that audio file. Please upload a valid MP3, WAV, M4A, OGG, or WebM audio file.'
      );
    }
  };

  const handleUploadAudioFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processUploadedAudioFile(file);
  };

  const handleAudioDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingAudio(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('audio/') && !/\.(mp3|wav|m4a|ogg|webm|aac|flac)$/i.test(file.name)) {
      setMicError('Please drop an audio file (MP3, WAV, M4A, OGG, or WebM).');
      return;
    }
    await processUploadedAudioFile(file);
  };

  // Synchronized Playback Controls
  const handlePlay = async () => {
    const audio = audioElRef.current;
    if (!audio || !audioUrl) return;
    if (audio.ended || audio.currentTime >= durationSec - 0.05) {
      audio.currentTime = 0;
      setPlaybackTime(0);
    }
    try {
      await audio.play();
      setIsPlaying(true);
      void startMusicPreview(audio.currentTime);
    } catch (err) {
      setMicError(err instanceof Error ? err.message : 'Unable to play recorded audio.');
    }
  };

  const handlePausePlayback = () => {
    const audio = audioElRef.current;
    if (audio && !audio.paused) {
      audio.pause();
    }
    stopMusicPreview();
    setIsPlaying(false);
  };

  const handleRestartPlayback = async () => {
    const audio = audioElRef.current;
    if (!audio || !audioUrl) return;
    audio.currentTime = 0;
    setPlaybackTime(0);
    await handlePlay();
  };

  const handleStopPlayback = () => {
    const audio = audioElRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    stopMusicPreview();
    setPlaybackTime(0);
    setIsPlaying(false);
  };

  const handleSeek = (nextTime: number) => {
    const audio = audioElRef.current;
    if (!audio) return;
    audio.currentTime = nextTime;
    setPlaybackTime(nextTime);
    if (isPlaying) {
      void startMusicPreview(nextTime);
    }
  };

  // Automatic Real Hindi/English Transcription via Server Gemini API
  const handleAutoTranscribe = async () => {
    if (!audioBlob) return;
    setTranscribing(true);
    setTranscribeError(null);
    try {
      const res = await transcribeRecordedAudio(audioBlob, durationSec, subtitleSettings.language);
      if (res.segments.length === 0) {
        setTranscribeError(
          'No spoken words were detected in this recording. Speak clearly or add subtitle lines manually.'
        );
      } else {
        setSubtitles(res.segments);
        setSubtitleSettings((s) => ({ ...s, enabled: true }));
      }
    } catch (err) {
      setTranscribeError(err instanceof Error ? err.message : 'Subtitle transcription failed.');
    } finally {
      setTranscribing(false);
    }
  };

  const handleAddSubtitleLine = () => {
    const lastEnd = subtitles.length > 0 ? subtitles[subtitles.length - 1].endSec : 0;
    const startSec = Math.min(Math.max(0, lastEnd), Math.max(0, durationSec - 0.5));
    const endSec = Math.min(durationSec || 3, startSec + 2.5);
    setSubtitles((prev) => [
      ...prev,
      {
        id: `manual-${Date.now()}`,
        startSec: Number(startSec.toFixed(2)),
        endSec: Number(endSec.toFixed(2)),
        text: '',
      },
    ]);
    setSubtitleSettings((s) => ({ ...s, enabled: true }));
  };

  // Live Wardrobe Customizer (#5)
  const updateWardrobeOverride = (patch: Partial<CharacterAppearanceOverride>) => {
    const targetId = wardrobeTargetChar.id;
    setAppearanceByCharId((prev) => {
      const merged = { ...(prev[targetId] ?? {}), ...patch };
      return saveModelAppearanceOverride(targetId, merged);
    });
  };

  const resetWardrobeOverride = () => {
    const targetId = wardrobeTargetChar.id;
    setAppearanceByCharId(() => clearModelAppearanceOverride(targetId));
  };

  // Channel Logo Upload (#2) — resizes cleanly to <= 160px PNG for fast canvas draw & tiny localStorage footprint
  const handleUploadBrandLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const maxDim = 160;
      const scale = Math.min(1, maxDim / Math.max(1, img.width, img.height));
      const w = Math.max(24, Math.round(img.width * scale));
      const h = Math.max(24, Math.round(img.height * scale));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = c.toDataURL('image/png');
        setChannelBranding((prev) => ({ ...prev, logoDataUrl: dataUrl }));
      }
      c.width = 0;
      c.height = 0;
      URL.revokeObjectURL(url);
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  };

  // 1-Click HD Thumbnail / Poster Maker (#4) — Unlocked with Active Subscription
  const handleDownloadPoster = async () => {
    if (!hasActiveSubscription) {
      setPosterNotice('Subscription required for HD Thumbnail PNG export.');
      onOpenPlans?.();
      return;
    }
    if (isGeneratingPoster || isExporting) return;
    setIsGeneratingPoster(true);
    setPosterNotice(null);
    try {
      const res = await exportHdThumbnailPoster({
        character: effectivePrimaryCharacter,
        reaction,
        action,
        prop,
        duet,
        partnerAppearanceOverride,
        cameraShot,
        cameraFx,
        viralOverlay,
        channelBranding,
        isPaidUser,
        background: selectedBackground,
        customBackground,
        customGlbUrl,
        lightingMood,
        poster: posterConfig,
      });
      const url = URL.createObjectURL(res.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      setPosterNotice(`Downloaded ${res.width}×${res.height} HD PNG thumbnail!`);
    } catch (err) {
      setPosterNotice(err instanceof Error ? err.message : 'Could not render thumbnail.');
    } finally {
      setIsGeneratingPoster(false);
    }
  };

  // Cloud Save Scene Preset (#6)
  const handleSaveCurrentPreset = async () => {
    if (!onSaveScenePreset || savingPreset) return;
    setSavingPreset(true);
    setPresetNotice(null);
    try {
      const fallbackName = `${effectivePrimaryCharacter.name} · ${getActionPreset(action).label}`;
      const cleanName = (presetNameInput.trim() || fallbackName).slice(0, 80);
      const record: ScenePresetRecord = {
        id: `preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ownerId: userUid || 'guest',
        name: cleanName,
        characterId: character.id,
        reaction,
        action,
        prop,
        cameraShot,
        backgroundId,
        musicMood,
        voiceEffect,
        cameraFx,
        viralOverlay,
        appearanceOverride: primaryAppearanceOverride ?? undefined,
        duetEnabled: duet.enabled,
        partnerCharacterId: duet.partnerCharacterId,
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
      };
      await onSaveScenePreset(record);
      setPresetNameInput('');
      setPresetNotice(
        userUid
          ? `Saved "${cleanName}" to your Cloud Presets!`
          : `Saved "${cleanName}" on this device (Sign in to sync across devices).`
      );
    } catch (err) {
      setPresetNotice(err instanceof Error ? err.message : 'Could not save scene preset.');
    } finally {
      setSavingPreset(false);
    }
  };

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
  };

  const videoCreditCost = wallet?.costs?.videoGeneration ?? 20;
  const hasEnoughVideoCredits = !wallet || wallet.availableCredits >= videoCreditCost;

  // Real Video Export Pipeline with credit check + atomic credit reservation & automatic failure/cancel refund
  const handleGenerateVideo = async () => {
    if (!hasEnoughVideoCredits) {
      setExportError(
        `आपके पास पर्याप्त क्रेडिट नहीं हैं (${wallet?.availableCredits ?? 0}/${videoCreditCost} cr)। आगे एक्सपोर्ट करने के लिए प्लान या क्रेडिट खरीदें।`
      );
      onOpenPlans?.();
      return;
    }
    if (!audioBuffer || visemeTimeline.length === 0 || isExporting) return;
    handleStopPlayback();
    exportAbortRef.current?.abort();
    const abortController = new AbortController();
    exportAbortRef.current = abortController;

    setIsExporting(true);
    setExportProgress(2);
    setExportStage('Reserving 20 credits...');
    setExportError(null);
    setShareFeedback(null);

    let reservedJobId: string | null = null;
    try {
      const idempotencyKey = buildIdempotencyKey(`vid_${projectId.slice(-8)}`);
      const reservation = await reserveCredits('video_generation', idempotencyKey, {
        projectId,
        aspectRatio,
        quality: exportQuality,
      });
      reservedJobId = reservation.job.jobId;
      onWalletUpdated?.(reservation.wallet);

      setExportStage('Initializing video encoder...');
      // Give the live 3D stage one frame to pause so GPU memory stays dedicated to export
      await new Promise((r) => window.setTimeout(r, 60));

      const result = await exportTalkingAvatarVideo({
        character: effectivePrimaryCharacter,
        reaction,
        action,
        prop,
        talkingMotionIntensity,
        autoDialogueReactions,
        manualReactionOverride,
        duet,
        partnerAppearanceOverride,
        viralOverlay,
        introCard,
        sfxEvents,
        cameraShot,
        autoCameraMovement,
        cameraBehaviorMode,
        lightingMood,
        sceneAmbienceEnabled,
        timelineCues,
        cameraFx,
        channelBranding,
        isPaidUser,
        customGlbUrl,
        background: selectedBackground,
        customBackground,
        voiceBuffer: audioBuffer,
        visemeTimeline,
        aspectRatio,
        quality: exportQuality,
        subtitles,
        subtitleSettings,
        musicMood,
        signal: abortController.signal,
        onProgress: (pct, label) => {
          setExportProgress(pct);
          setExportStage(label);
        },
      });

      const committed = await commitCredits(reservedJobId);
      onWalletUpdated?.(committed.wallet);
      reservedJobId = null;

      const url = URL.createObjectURL(result.blob);
      setExportedVideoUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
      setExportedVideo(result);

      // Persist video blob locally & sync project metadata
      await saveMediaBlob(projectId, 'video', result.blob);
      if (audioBlob) {
        await saveMediaBlob(projectId, 'audio', audioBlob);
      }

      const fullTranscript = subtitles.map((s) => s.text).join(' ').trim();
      const resolvedTitle = projectTitle.trim() || `${character.name} Reaction`;
      onVideoExported({
        id: projectId,
        ownerId: userUid || 'guest',
        title: resolvedTitle,
        characterId: character.id,
        emotion: getBaseEmotionForReaction(reaction),
        durationSec: Number(result.durationSec.toFixed(2)),
        aspectRatio,
        backgroundId,
        transcript: fullTranscript,
        format: result.extension,
        exported: true,
        downloaded: false,
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
        hasLocalAudio: true,
        hasLocalVideo: true,
      });

      const historyItem: RecentExportItem = {
        id: `exp-${Date.now()}`,
        title: resolvedTitle,
        characterName: duet.enabled
          ? `${character.name} + ${getCharacterById(duet.partnerCharacterId).name}`
          : character.name,
        backgroundId,
        aspectRatio,
        format: result.extension,
        durationSec: Number(result.durationSec.toFixed(1)),
        sizeMb: Number((result.blob.size / (1024 * 1024)).toFixed(2)),
        createdAtMs: Date.now(),
      };
      setRecentExports((prev) => {
        const next = [historyItem, ...prev].slice(0, 6);
        try {
          window.localStorage.setItem('talk3d:recent-exports-v1', JSON.stringify(next));
        } catch {
          // Ignore storage quota errors
        }
        return next;
      });

      // Automatically prompt user for feedback after every successful video generation
      const partnerForFeedback = duet.enabled ? getCharacterById(duet.partnerCharacterId) : null;
      setExportFeedbackContext({
        projectId,
        projectTitle: resolvedTitle,
        characterName: partnerForFeedback
          ? `${character.name} + ${partnerForFeedback.name}`
          : character.name,
        aspectRatio,
        format: result.extension,
        durationSec: Number(result.durationSec.toFixed(2)),
        isDuet: duet.enabled,
      });
      setShowPostExportFeedback(true);
    } catch (err) {
      const wasCancelled = err instanceof VideoExportCancelledError || abortController.signal.aborted;
      if (reservedJobId) {
        try {
          const released = await releaseCredits(
            reservedJobId,
            wasCancelled ? 'cancelled' : 'export_failed'
          );
          onWalletUpdated?.(released.wallet);
        } catch {
          // Best-effort client refund release
        }
      }
      if (err instanceof BillingApiError && err.wallet) {
        onWalletUpdated?.(err.wallet);
      }
      if (wasCancelled) {
        setExportStage('');
        setExportProgress(0);
      } else {
        setExportError(
          err instanceof Error
            ? err.message
            : 'Video generation failed on this browser. Try switching to 720p quality.'
        );
      }
    } finally {
      if (exportAbortRef.current === abortController) {
        exportAbortRef.current = null;
      }
      setIsExporting(false);
    }
  };

  const handleDownloadVideo = () => {
    if (!exportedVideo || !exportedVideoUrl) return;
    const slug = (projectTitle || character.name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const filename = `${APP_CONFIG.APP_NAME.toLowerCase()}-${slug || 'video'}.${exportedVideo.extension}`;
    const a = document.createElement('a');
    a.href = exportedVideoUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    onVideoDownloaded(projectId);
    setShareFeedback(`Saved ${filename} to your device.`);
  };

  const handleShareVideo = async () => {
    if (!exportedVideo) return;
    setShareFeedback(null);
    const filename = `${APP_CONFIG.APP_NAME.toLowerCase()}-${character.name.toLowerCase()}.${exportedVideo.extension}`;
    const file = new File([exportedVideo.blob], filename, { type: exportedVideo.mimeType });

    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      try {
        await navigator.share({
          title: `${projectTitle} — ${APP_CONFIG.APP_NAME}`,
          text: `Made with ${APP_CONFIG.APP_NAME}`,
          files: [file],
        });
        setShareFeedback('Shared successfully.');
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }

    // Reliable fallback for browsers without native file sharing
    handleDownloadVideo();
    setShareFeedback(
      'Native file sharing is unavailable in this browser — video downloaded so you can upload it directly to WhatsApp, Instagram, or Facebook.'
    );
  };

  const handleCustomGlbUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const url = URL.createObjectURL(file);
    setCustomGlbUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });
  };

  const handleExportGlb = async () => {
    if (!activeRigRootRef.current) return;
    try {
      const glbBlob = await exportCharacterToGlb(activeRigRootRef.current);
      const url = URL.createObjectURL(glbBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${character.id}.glb`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to export GLB.');
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl overflow-x-clip px-3 pt-4 pb-24 sm:px-6 sm:pt-5 lg:px-8 lg:pb-12">
      {/* Hidden native audio element driving exact synced playback */}
      <audio
        ref={audioElRef}
        src={audioUrl ?? undefined}
        onEnded={() => {
          setIsPlaying(false);
          stopMusicPreview();
          setPlaybackTime(durationSec);
        }}
        onError={() => {
          setIsPlaying(false);
          stopMusicPreview();
          setMicError('Audio playback failed in this browser. Try regenerating or uploading another file.');
        }}
        preload="auto"
      />

      {/* Compact 1-Line Top Character Bar (maximizes 3D stage space on mobile!) */}
      <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-2.5 py-2 sm:px-3 dark:border-slate-800/80 dark:bg-[#131B31]">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <div
            className={`inline-flex min-h-[38px] min-w-0 items-center overflow-hidden rounded-xl transition-colors ${
              !isEditingPartner
                ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                : 'border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800/80 dark:bg-[#0E1528] dark:text-slate-100'
            }`}
          >
            <button
              type="button"
              onClick={() => setEditingSlot('primary')}
              className="inline-flex h-full min-w-0 items-center gap-1.5 px-2.5 text-xs font-bold whitespace-nowrap"
            >
              <span className="max-w-[96px] truncate sm:max-w-[140px]">{character.name}</span>
            </button>
            <button
              type="button"
              onClick={() => openModelPicker('primary')}
              className={`flex h-full shrink-0 items-center border-l px-2 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                !isEditingPartner
                  ? 'border-white/20 hover:bg-white/15'
                  : 'border-slate-200 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800'
              }`}
            >
              Change
            </button>
          </div>

          {duet.enabled ? (
            <>
              <button
                type="button"
                onClick={handleSwapModels}
                title="Swap Left & Right"
                aria-label="Swap Left & Right"
                className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
              </button>
              <div
                className={`inline-flex min-h-[38px] min-w-0 items-center overflow-hidden rounded-xl transition-colors ${
                  isEditingPartner
                    ? 'bg-[#FF4D3D] text-white'
                    : 'border border-[#FF4D3D]/40 bg-[#FF4D3D]/10 text-slate-900 dark:text-white'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setEditingSlot('partner')}
                  className="inline-flex h-full min-w-0 items-center px-2.5 text-xs font-bold whitespace-nowrap"
                >
                  <span className="max-w-[82px] truncate sm:max-w-[120px]">{partnerCharacter.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDuet((prev) => ({ ...prev, enabled: false, dialogueSpans: undefined }));
                    setEditingSlot('primary');
                  }}
                  title="Remove 2nd model"
                  aria-label="Remove 2nd model"
                  className={`flex h-full shrink-0 items-center border-l px-2 transition-colors ${
                    isEditingPartner
                      ? 'border-white/20 hover:bg-black/15 text-white'
                      : 'border-[#FF4D3D]/25 text-slate-500 hover:text-red-600 dark:text-slate-400'
                  }`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={handleAddSecondModel}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-[#FF4D3D]/40 bg-[#FF4D3D]/10 px-2.5 text-xs font-bold text-[#FF4D3D] transition-colors hover:bg-[#FF4D3D] hover:text-white whitespace-nowrap"
            >
              <Users className="h-3.5 w-3.5 shrink-0" />
              <span>+ Duet</span>
            </button>
          )}
        </div>

        <input
          type="text"
          value={projectTitle}
          onChange={(e) => setProjectTitle(e.target.value.slice(0, 120))}
          aria-label="Clip title"
          placeholder="Clip title..."
          className="hidden min-h-[38px] w-52 shrink-0 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none sm:block dark:border-slate-800/80 dark:bg-[#0E1528] dark:text-white dark:focus:border-[#8B5CF6]"
        />
      </div>

      {/* Main Studio Split: Live 3D Stage (Left) + Clean 4-Step Workspace (Right) */}
      <div className="grid grid-cols-1 items-start gap-3 sm:gap-5 lg:grid-cols-12 lg:gap-6">
        {/* Left Column: Clean Full-Body 3D Stage + 1-Tap Quick Action Bar */}
        <div className="min-w-0 space-y-2.5 lg:sticky lg:top-20 lg:col-span-7">
          <div
            ref={stageWrapperRef}
            className={`${
              mobileStagePinned ? 'sticky top-14 z-20 lg:static' : ''
            } -mx-3 bg-[#F8F9FB]/95 px-3 pt-1 pb-2 backdrop-blur-sm sm:mx-0 sm:bg-transparent sm:px-0 sm:pt-0 sm:pb-0 sm:backdrop-blur-none dark:bg-[#0B0F1E]/95 sm:dark:bg-transparent`}
          >
            <TalkingStage3D
              character={effectivePrimaryCharacter}
              reaction={reaction}
              action={action}
              prop={prop}
              talkingMotionIntensity={talkingMotionIntensity}
              autoDialogueReactions={autoDialogueReactions}
              manualReactionOverride={manualReactionOverride}
              duet={duet}
              partnerAppearanceOverride={partnerAppearanceOverride}
              viralOverlay={viralOverlay}
              introCard={introCard}
              cameraShot={cameraShot}
              autoCameraMovement={autoCameraMovement}
              cameraBehaviorMode={cameraBehaviorMode}
              lightingMood={lightingMood}
              fitFrame={fitFramePreview}
              timelineCues={timelineCues}
              cameraFx={cameraFx}
              channelBranding={channelBranding}
              isPaidUser={isPaidUser}
              sfxEvents={sfxEvents}
              customGlbUrl={customGlbUrl}
              background={selectedBackground}
              customBackground={customBackground}
              aspectRatio={aspectRatio}
              qualityMode={renderQuality}
              paused={isExporting || isGeneratingPoster}
              isPlaying={isPlaying}
              isRecording={recState === 'recording'}
              recordingSpeaker={recordingForSpeaker ?? 'left'}
              liveMicLevel={liveMicLevel}
              getPlaybackTimeSec={getPlaybackTimeSec}
              visemeTimeline={visemeTimeline}
              subtitles={subtitles}
              subtitleSettings={subtitleSettings}
              stageClassName={
                mobileStageExpanded
                  ? 'h-[440px] sm:h-[520px] lg:h-[560px]'
                  : 'h-[320px] sm:h-[400px] lg:h-[540px]'
              }
              onRigReady={(root) => {
                activeRigRootRef.current = root;
              }}
            />

            {/* 1-Tap Quick Action Bar (Play / Voice / Export + Mobile Pin/Expand) */}
            <div className="mt-2 flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-2.5 py-2 dark:border-slate-800/80 dark:bg-[#131B31]">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMobileStagePinned((v) => !v)}
                  title={mobileStagePinned ? 'Unpin preview' : 'Pin preview on top'}
                  aria-label={mobileStagePinned ? 'Unpin preview' : 'Pin preview on top'}
                  className={`inline-flex h-[40px] w-[40px] items-center justify-center rounded-xl border transition-colors lg:hidden ${
                    mobileStagePinned
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-[#7C3AED] dark:bg-[#7C3AED]'
                      : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-200'
                  }`}
                >
                  {mobileStagePinned ? <Pin className="h-4 w-4" /> : <PinOff className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => setMobileStageExpanded((v) => !v)}
                  title={mobileStageExpanded ? 'Smaller stage' : 'Larger stage'}
                  aria-label={mobileStageExpanded ? 'Smaller stage' : 'Larger stage'}
                  className="inline-flex h-[40px] w-[40px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:bg-slate-100 lg:hidden dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-200"
                >
                  {mobileStageExpanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => setFitFramePreview((v) => !v)}
                  title={`Fit ${aspectRatio} exact preview frame`}
                  aria-label={`Fit ${aspectRatio} exact preview frame`}
                  aria-pressed={fitFramePreview}
                  className={`inline-flex h-[40px] items-center gap-1 rounded-xl border px-2.5 text-[11px] font-bold transition-colors whitespace-nowrap ${
                    fitFramePreview
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-[#7C3AED] dark:bg-[#7C3AED]'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-200'
                  }`}
                >
                  <RectangleVertical className="h-3.5 w-3.5" />
                  <span>{fitFramePreview ? `Fit ${aspectRatio}` : 'Fit'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (audioBuffer && audioUrl) {
                      revealMobilePreviewIfNeeded();
                      if (isPlaying) handlePausePlayback();
                      else void handlePlay();
                    } else {
                      selectStudioStep('voice');
                    }
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-900 transition-colors hover:bg-slate-100 whitespace-nowrap dark:border-slate-700 dark:bg-[#0E1528] dark:text-white dark:hover:bg-[#1E293B]"
                >
                  {audioBuffer && audioUrl ? (
                    isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />
                  ) : (
                    <Mic className="h-3.5 w-3.5 text-[#FF4D3D]" />
                  )}
                  <span>{audioBuffer && audioUrl ? (isPlaying ? 'Pause' : 'Play') : 'Voice'}</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {audioBuffer && audioUrl && (
                  <button
                    type="button"
                    onClick={() => selectStudioStep('voice')}
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-[#131B31] dark:text-slate-200"
                  >
                    <Mic className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Voice</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => selectStudioStep('export')}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#FF4D3D] px-3.5 text-xs font-bold text-white transition-colors hover:bg-[#EA3E2E] whitespace-nowrap"
                >
                  <Film className="h-3.5 w-3.5" />
                  <span>Export</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Unified 4-Step + Pro Studio Workspace */}
        <div className="min-w-0 rounded-2xl border border-slate-200 bg-white lg:col-span-5 dark:border-slate-800/80 dark:bg-[#131B31]">
          {/* Primary 4-Step Navigation + Pro Drawer Tab */}
          <div className="grid grid-cols-5 gap-1 border-b border-slate-200 p-1.5 dark:border-slate-800/80">
            {(
              [
                { id: 'cast', label: 'Cast', step: '1', icon: Users },
                { id: 'voice', label: 'Voice', step: '2', icon: Mic },
                { id: 'style', label: 'Style', step: '3', icon: Sparkles },
                { id: 'export', label: 'Export', step: '4', icon: Film },
                { id: 'pro', label: 'Pro', step: '', icon: SlidersHorizontal },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = studioStep === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectStudioStep(item.id)}
                  className={`flex min-h-[48px] min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[11px] font-bold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#1E293B] dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="max-w-full truncate">
                    {item.step ? `${item.step}. ${item.label}` : item.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Clean Contextual Sub-Tabs for the Active Step */}
          {studioStep === 'cast' && (
            <div className="flex items-center gap-1 border-b border-slate-100 bg-slate-50/70 p-2 dark:border-slate-800/80 dark:bg-[#0E1528]/70">
              {(
                [
                  { id: 'models', label: 'Models' },
                  { id: 'look', label: 'Look & FX' },
                ] as const
              ).map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => {
                    setCastSubTab(sub.id);
                    if (sub.id === 'look') setActiveTab('look');
                  }}
                  className={`min-h-[38px] flex-1 rounded-lg px-3 text-xs font-bold transition-colors whitespace-nowrap ${
                    castSubTab === sub.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#131B31] dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>
          )}

          {studioStep === 'voice' && (
            <div className="flex items-center gap-1 border-b border-slate-100 bg-slate-50/70 p-2 dark:border-slate-800/80 dark:bg-[#0E1528]/70">
              {(
                [
                  { id: 'tts', label: 'AI Voice' },
                  { id: 'record', label: 'Mic / File' },
                  { id: 'fx', label: 'Voice FX' },
                ] as const
              ).map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => {
                    setVoiceSubTab(sub.id);
                    if (sub.id === 'fx') setActiveTab('audio');
                  }}
                  className={`min-h-[38px] flex-1 rounded-lg px-2 text-xs font-bold transition-colors whitespace-nowrap ${
                    voiceSubTab === sub.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#131B31] dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>
          )}

          {studioStep === 'style' && (
            <div className="flex items-center gap-1 border-b border-slate-100 bg-slate-50/70 p-2 dark:border-slate-800/80 dark:bg-[#0E1528]/70">
              {(
                [
                  { id: 'quick', label: 'Quick' },
                  { id: 'action', label: 'Action' },
                  { id: 'scene', label: 'Scene' },
                ] as const
              ).map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => {
                    setStyleSubTab(sub.id);
                    if (sub.id === 'scene') setActiveTab('background');
                  }}
                  className={`min-h-[38px] flex-1 rounded-lg px-3 text-xs font-bold transition-colors whitespace-nowrap ${
                    styleSubTab === sub.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#131B31] dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>
          )}

          {studioStep === 'export' && (
            <div className="flex items-center gap-1 border-b border-slate-100 bg-slate-50/70 p-2 dark:border-slate-800/80 dark:bg-[#0E1528]/70">
              {(
                [
                  { id: 'video', label: 'Video' },
                  { id: 'captions', label: 'Captions' },
                ] as const
              ).map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => {
                    setExportSubTab(sub.id);
                    setActiveTab(sub.id === 'captions' ? 'subtitles' : 'export');
                  }}
                  className={`min-h-[38px] flex-1 rounded-lg px-3 text-xs font-bold transition-colors whitespace-nowrap ${
                    exportSubTab === sub.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#131B31] dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>
          )}

          <div className="space-y-5 p-3.5 sm:p-5">
            {/* STEP 1A: CAST — MODELS, DUET, PHOTO TO 3D RIG */}
            {studioStep === 'cast' && castSubTab === 'models' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-[13px] font-bold text-slate-900 dark:text-white">
                      Choose Character
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {allAvailableCharacters.length} ready 3D models · Tap to switch
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openModelPicker(isEditingPartner ? 'partner' : 'primary')}
                      className="inline-flex min-h-[38px] items-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800 hover:bg-slate-100 whitespace-nowrap dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-100"
                    >
                      All Models
                    </button>
                    <button
                      type="button"
                      onClick={() => setImageTo3dSlot(isEditingPartner ? 'partner' : 'primary')}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800 whitespace-nowrap dark:bg-[#7C3AED]"
                    >
                      <Wand2 className="h-3.5 w-3.5" />
                      <span>Photo to 3D</span>
                    </button>
                  </div>
                </div>

                {duet.enabled && (
                  <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800/80 dark:bg-[#0E1528]">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <select
                        aria-label="Choose 1st Model (Left)"
                        value={character.id}
                        onChange={(e) => {
                          const chosen =
                            allAvailableCharacters.find((c) => c.id === e.target.value) ??
                            getCharacterById(e.target.value);
                          setCustomGlbUrl(undefined);
                          onSelectCharacter(chosen);
                          setEditingSlot('primary');
                        }}
                        className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-[#131B31] dark:text-white"
                      >
                        {allAvailableCharacters.map((c) => (
                          <option key={c.id} value={c.id}>
                            1. {c.name}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Choose 2nd Model (Right)"
                        value={duet.partnerCharacterId}
                        onChange={(e) => {
                          const chosen =
                            allAvailableCharacters.find((c) => c.id === e.target.value) ??
                            getCharacterById(e.target.value);
                          setDuet((prev) => ({
                            ...prev,
                            partnerCharacterId: chosen.id,
                            partnerReaction: chosen.defaultReaction ?? prev.partnerReaction,
                          }));
                          setEditingSlot('partner');
                        }}
                        className="min-h-[40px] w-full rounded-lg border border-[#FF4D3D]/50 bg-white px-2.5 text-xs font-bold text-slate-900 dark:bg-[#131B31] dark:text-white"
                      >
                        {allAvailableCharacters.map((c) => (
                          <option key={c.id} value={c.id}>
                            2. {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    {duetAudioMode === 'single' && (
                      <div className="grid grid-cols-4 gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-[#131B31]">
                        {(
                          [
                            { id: 'auto-alternate', label: 'Alternate' },
                            { id: 'left', label: 'Left' },
                            { id: 'right', label: 'Right' },
                            { id: 'both', label: 'Both' },
                          ] as Array<{ id: DuetSpeakerMode; label: string }>
                        ).map((mode) => (
                          <button
                            key={mode.id}
                            type="button"
                            onClick={() => setDuet((prev) => ({ ...prev, speakerMode: mode.id }))}
                            className={`min-h-[34px] rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
                              duet.speakerMode === mode.id
                                ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                                : 'text-slate-700 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-800'
                            }`}
                          >
                            {mode.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-800/80 dark:bg-[#0E1528]">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'animal', label: 'Animals' },
                        { id: 'human', label: 'Humans' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setStudioSpeciesFilter(f.id)}
                        className={`min-h-[34px] rounded-lg px-3 text-xs font-bold transition-colors whitespace-nowrap ${
                          studioSpeciesFilter === f.id
                            ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  {duet.enabled && (
                    <button
                      type="button"
                      onClick={() => setEditingSlot(isEditingPartner ? 'primary' : 'partner')}
                      className={`min-h-[36px] rounded-lg px-2.5 text-[11px] font-bold whitespace-nowrap ${
                        isEditingPartner ? 'bg-[#FF4D3D] text-white' : 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                      }`}
                    >
                      {isEditingPartner ? 'Editing 2nd' : 'Editing 1st'}
                    </button>
                  )}
                </div>

                <div className="max-h-[300px] overflow-y-auto overscroll-contain pr-0.5">
                <div className="grid auto-rows-max grid-cols-2 gap-2 sm:grid-cols-3">
                  {allAvailableCharacters
                    .filter((c) => studioSpeciesFilter === 'all' || (c.speciesGroup ?? 'human') === studioSpeciesFilter)
                    .map((c) => {
                      const active = isEditingPartner
                        ? c.id === duet.partnerCharacterId
                        : c.id === character.id && !customGlbUrl;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            if (isEditingPartner) {
                              setDuet((prev) => ({ ...prev, partnerCharacterId: c.id }));
                            } else {
                              setCustomGlbUrl(undefined);
                              onSelectCharacter(c);
                            }
                          }}
                          className={`min-h-[52px] w-full rounded-xl border px-3 py-2 text-left transition-colors ${
                            active
                              ? isEditingPartner
                                ? 'border-[#FF4D3D] bg-[#FF4D3D] text-white'
                                : 'border-slate-900 bg-slate-900 text-white dark:border-[#7C3AED] dark:bg-[#7C3AED]'
                              : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 dark:border-slate-800/80 dark:bg-[#0E1528] dark:text-slate-100 dark:hover:bg-[#18223D]'
                          }`}
                        >
                          <span className="block truncate text-xs font-bold">{c.name}</span>
                          <span className={`block truncate text-[10px] ${active ? 'text-white/80' : 'text-slate-500 dark:text-slate-400'}`}>
                            {c.emotionLabel}
                          </span>
                        </button>
                      );
                    })}
                </div>
                </div>
              </div>
            )}

          {/* STEP 3A: STYLE -> QUICK (Viral Templates) */}
          <div className={studioStep === 'style' && styleSubTab === 'quick' ? 'block' : 'hidden'}>
          <StudioAccordion
            flat
            icon={<Flame className="h-4 w-4" />}
            accent="coral"
            title="Viral Templates"
            subtitle="1-Tap Breaking News, Fight, Shayari & Status"
            badge={
              activeTemplateId
                ? VIRAL_TEMPLATES.find((t) => t.id === activeTemplateId)?.title || 'Active'
                : `${VIRAL_TEMPLATES.length} Modes`
            }
            open={openSections.templates}
            onToggle={() => toggleSection('templates')}
            headerRight={
              <div className="flex items-center gap-1.5">
                <div
                  className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-[#0E1528]"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setDuet((d) => ({ ...d, enabled: false }));
                      setEditingSlot('primary');
                    }}
                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold transition-colors ${
                      !duet.enabled
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-[#6D28D9] dark:text-white'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    Solo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDuet((prev) => {
                        const safePartnerId =
                          prev.partnerCharacterId && prev.partnerCharacterId !== character.id
                            ? prev.partnerCharacterId
                            : (CHARACTERS.find((c) => c.id !== character.id)?.id ?? prev.partnerCharacterId);
                        return { ...prev, enabled: true, partnerCharacterId: safePartnerId };
                      });
                    }}
                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold transition-colors ${
                      duet.enabled
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-[#6D28D9] dark:text-white'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    Duet
                  </button>
                </div>
                {activeTemplateId && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTemplateId(null);
                      setSuggestedScript(null);
                      setViralOverlay((v) => ({ ...v, mode: 'none' }));
                      setDuet((d) => ({ ...d, enabled: false }));
                      setProp('none');
                    }}
                    className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-800/80 dark:text-slate-300 dark:hover:bg-[#18223D]"
                  >
                    Reset
                  </button>
                )}
              </div>
            }
          >
            <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
              {VIRAL_TEMPLATES.map((tpl) => {
                const active = activeTemplateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      handleApplyViralTemplate(tpl);
                      revealMobilePreviewIfNeeded();
                    }}
                    className={`shrink-0 rounded-xl border px-3 py-2 text-left transition-colors ${
                      active
                        ? 'border-[#FF4D3D] bg-[#FF4D3D] text-white shadow-sm'
                        : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-slate-900 hover:bg-white dark:border-slate-800/80 dark:bg-[#0E1528] dark:text-slate-100 dark:hover:border-[#8B5CF6] dark:hover:bg-[#18223D]'
                    }`}
                  >
                    <div className="text-xs font-bold whitespace-nowrap">{tpl.hindiTitle}</div>
                    <div
                      className={`text-[10px] whitespace-nowrap ${
                        active ? 'text-white/85' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {tpl.title}
                    </div>
                  </button>
                );
              })}
            </div>
            {suggestedScript && (
              <div className="mt-2.5 flex items-start justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
                <div>
                  <span className="font-bold">Viral Script Idea (बोलकर रिकॉर्ड करें): </span>
                  <span>“{suggestedScript}”</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSuggestedScript(null)}
                  aria-label="Dismiss script"
                  className="shrink-0 text-amber-700 hover:text-amber-950 dark:text-amber-300"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </StudioAccordion>
          </div>

          {/* STEP 3B: STYLE -> ACTION (Body Action & Camera Shot) */}
          <div className={studioStep === 'style' && styleSubTab === 'action' ? 'block' : 'hidden'}>
          <StudioAccordion
            flat
            icon={<Footprints className="h-4 w-4" />}
            title="Body Action & Camera"
            subtitle={isEditingPartner ? `Editing ${partnerCharacter.name}` : `Editing ${character.name}`}
            badge={`${getActionPreset(controlledAction).label} · ${
              CAMERA_SHOT_PRESETS.find((s) => s.id === cameraShot)?.label || cameraShot
            }`}
            open={true}
            onToggle={() => toggleSection('action')}
          >
            <div>
            {duet.enabled && (
              <div className="mb-3 flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800/80 dark:bg-[#0E1528]">
                <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                  Editing Action, Props &amp; Reaction for:
                </span>
                <div className="grid grid-cols-2 gap-1.5 sm:flex sm:items-center">
                  <button
                    type="button"
                    onClick={() => setEditingSlot('primary')}
                    className={`truncate rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                      !isEditingPartner
                        ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#1E293B]'
                    }`}
                  >
                    Left 1 · {character.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingSlot('partner')}
                    className={`truncate rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                      isEditingPartner
                        ? 'bg-[#FF4D3D] text-white'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#1E293B]'
                    }`}
                  >
                    Right 2 · {partnerCharacter.name}
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-2">
                <Footprints className="h-4 w-4 shrink-0 text-slate-900 dark:text-white" />
                <h2 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  Body Action · एक्शन ({isEditingPartner ? partnerCharacter.name : character.name})
                </h2>
              </div>
              <div className="grid w-full grid-cols-4 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 sm:flex sm:w-auto dark:border-slate-800/80 dark:bg-[#0E1528]">
                <Camera className="ml-1.5 hidden h-3.5 w-3.5 text-slate-500 sm:block dark:text-slate-400" />
                {CAMERA_SHOT_PRESETS.map((shot) => {
                  const active = cameraShot === shot.id;
                  return (
                    <button
                      key={shot.id}
                      type="button"
                      onClick={() => setCameraShot(shot.id)}
                      title={`${shot.label} (${shot.hindiLabel})`}
                      className={`min-h-[32px] truncate rounded-lg px-2 py-1 text-[11px] font-bold transition-colors ${
                        active
                          ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                          : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#18223D] dark:hover:text-white'
                      }`}
                    >
                      {shot.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {getActionPreset(controlledAction).shortDesc}
            </p>

            {/* 3-Mode Auto Camera Selector (Smooth Auto / Podcast Auto-Cut / Static OFF) */}
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-slate-800/80 dark:bg-[#0E1528]">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Camera className="h-4 w-4 shrink-0 text-[#FF4D3D]" />
                  <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                    Camera Mode · ऑटो कैमरा
                  </span>
                </div>
                <span className="shrink-0 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  9:16 Safe
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'smooth-auto', label: 'Auto Smooth', hindi: 'स्मूथ ज़ूम' },
                    { id: 'podcast-cut', label: 'Podcast Cut', hindi: 'स्पीकर फोकस' },
                    { id: 'static', label: 'Static OFF', hindi: 'बंद' },
                  ] as Array<{ id: CameraBehaviorMode; label: string; hindi: string }>
                ).map((mode) => {
                  const active = cameraBehaviorMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setCameraBehaviorMode(mode.id)}
                      className={`min-h-[40px] rounded-lg px-2 py-1.5 text-center transition-colors ${
                        active
                          ? 'bg-emerald-600 text-white'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#1E293B]'
                      }`}
                    >
                      <div className="truncate text-[11px] font-bold">{mode.label}</div>
                      <div className="truncate text-[10px] opacity-85">{mode.hindi}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 1-Tap Seating Mode Controls (Solo Sit/Stand or Duet 4-Button Mix + Swap L↔R) */}
            <div className="mt-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-slate-800/80 dark:bg-[#0E1528]">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                  {duet.enabled ? 'Seating Mode · बैठना / खड़ा रहना' : 'Pose · बैठें या खड़े रहें'}
                </span>
                {duet.enabled ? (
                  <button
                    type="button"
                    onClick={handleSwapModels}
                    className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[10px] font-bold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#131B31] dark:text-slate-100"
                  >
                    <ArrowLeftRight className="h-3 w-3" />
                    Swap L↔R
                  </button>
                ) : (
                  <span className="shrink-0 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    Auto-aligns with chairs
                  </span>
                )}
              </div>
              {duet.enabled ? (
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {[
                    {
                      key: 'both-sit',
                      label: 'Both Sit',
                      hindi: 'दोनों बैठें',
                      left: 'sit' as ActionType,
                      right: 'sit' as ActionType,
                    },
                    {
                      key: 'both-stand',
                      label: 'Both Stand',
                      hindi: 'दोनों खड़े',
                      left: 'stand' as ActionType,
                      right: 'stand' as ActionType,
                    },
                    {
                      key: 'left-sit-right-stand',
                      label: 'Left Sit · Right Stand',
                      hindi: '1 बैठे · 2 खड़ा',
                      left: 'sit' as ActionType,
                      right: 'stand' as ActionType,
                    },
                    {
                      key: 'left-stand-right-sit',
                      label: 'Left Stand · Right Sit',
                      hindi: '1 खड़ा · 2 बैठे',
                      left: 'stand' as ActionType,
                      right: 'sit' as ActionType,
                    },
                  ].map((opt) => {
                    const leftIsSit = isSeatedActionType(action);
                    const rightIsSit = isSeatedActionType(duet.partnerAction);
                    const active =
                      (opt.left === 'sit' ? leftIsSit : !leftIsSit) &&
                      (opt.right === 'sit' ? rightIsSit : !rightIsSit);
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => {
                          setAction(opt.left);
                          setDuet((prev) => ({ ...prev, partnerAction: opt.right }));
                          if (cameraShot === 'closeup') setCameraShot('medium');
                        }}
                        className={`min-h-[42px] rounded-lg px-2 py-1.5 text-center transition-colors ${
                          active
                            ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#1E293B]'
                        }`}
                      >
                        <div className="truncate text-[11px] font-bold">{opt.label}</div>
                        <div className="truncate text-[10px] opacity-80">{opt.hindi}</div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { id: 'sit' as ActionType, label: 'Sit · बैठें' },
                    { id: 'stand' as ActionType, label: 'Stand · खड़े रहें' },
                  ].map((opt) => {
                    const isSit = isSeatedActionType(action);
                    const active = opt.id === 'sit' ? isSit : !isSit;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setAction(opt.id);
                          if (cameraShot === 'closeup') setCameraShot('medium');
                        }}
                        className={`min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                          active
                            ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#1E293B]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {ACTION_PRESETS.map((act) => {
                const active = controlledAction === act.id;
                const locked = Boolean(act.requiresSubscription && !hasActiveSubscription);
                return (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => {
                      if (locked) {
                        setSubscriptionNotice(
                          `${act.label} (${act.hindiLabel}) work action unlocks with a TALK3D Subscription.`
                        );
                        onOpenPlans?.();
                        return;
                      }
                      setSubscriptionNotice(null);
                      if (isEditingPartner) {
                        setDuet((prev) => ({ ...prev, partnerAction: act.id }));
                      } else {
                        setAction(act.id);
                      }
                      if (
                        (act.id === 'walk' ||
                          act.id === 'run' ||
                          act.id === 'sit' ||
                          act.id === 'standup' ||
                          act.id === 'jump' ||
                          act.id.startsWith('work-') ||
                          act.id === 'lie-relax') &&
                        cameraShot === 'closeup'
                      ) {
                        setCameraShot('fullbody');
                      }
                    }}
                    className={`relative min-h-[42px] truncate rounded-xl px-2 py-2 text-xs font-semibold transition-colors sm:px-2.5 ${
                      active
                        ? isEditingPartner
                          ? 'bg-[#FF4D3D] text-white shadow-sm'
                          : 'bg-slate-900 text-white shadow-sm dark:bg-[#7C3AED]'
                        : locked
                          ? 'border border-amber-200 bg-amber-50/60 text-slate-700 hover:bg-amber-100/70 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-slate-200'
                          : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800/80 dark:bg-[#0E1528] dark:text-slate-200 dark:hover:bg-[#1E293B]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1">
                      {locked && <Lock className="h-3 w-3 shrink-0 text-amber-600" />}
                      <span className="truncate">
                        {act.label} · {act.hindiLabel}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            {subscriptionNotice && (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
                <span className="font-medium">{subscriptionNotice}</span>
                {onOpenPlans && (
                  <button
                    type="button"
                    onClick={onOpenPlans}
                    className="shrink-0 rounded-lg bg-[#FF4D3D] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#EA3E2E]"
                  >
                    Subscribe ₹299/mo
                  </button>
                )}
              </div>
            )}
          </div>
          </StudioAccordion>
          </div>

          {/* STEP 3B: STYLE -> ACTION (3D Props & Tools) */}
          <div className={studioStep === 'style' && styleSubTab === 'action' ? 'block' : 'hidden'}>
          <StudioAccordion
            flat
            icon={<Crown className="h-4 w-4" />}
            accent="amber"
            title="3D Props & Tools"
            subtitle={`For ${isEditingPartner ? partnerCharacter.name : character.name}`}
            badge={PROP_PRESETS.find((p) => p.id === controlledProp)?.label || 'None'}
            open={true}
            onToggle={() => toggleSection('props')}
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                <div className="flex items-center gap-1.5">
                  <Crown className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                  <span className="truncate">
                    3D Hand Tools &amp; Props ({isEditingPartner ? partnerCharacter.name : character.name}) · औजार व प्रॉप्स
                  </span>
                </div>
                {!hasActiveSubscription && (
                  <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800 border border-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:border-amber-500/30">
                    Tools unlock with Pro Plan
                  </span>
                )}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {PROP_PRESETS.map((p) => {
                  const active = controlledProp === p.id;
                  const locked = Boolean(p.requiresSubscription && !hasActiveSubscription);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        if (locked) {
                          setSubscriptionNotice(
                            `${p.label} (${p.hindiLabel}) hand tool unlocks with a TALK3D Subscription.`
                          );
                          onOpenPlans?.();
                          return;
                        }
                        setSubscriptionNotice(null);
                        if (isEditingPartner) {
                          setDuet((prev) => ({
                            ...prev,
                            partnerProp: p.id,
                            partnerAction: p.recommendedAction ?? prev.partnerAction,
                          }));
                        } else {
                          setProp(p.id);
                          if (p.recommendedAction) {
                            setAction(p.recommendedAction);
                            if (cameraShot === 'closeup') setCameraShot('fullbody');
                          }
                        }
                      }}
                      className={`min-h-[40px] truncate rounded-xl px-2 py-1.5 text-xs font-semibold transition-colors sm:px-2.5 ${
                        active
                          ? 'bg-amber-500 text-slate-950 shadow-sm dark:text-white'
                          : locked
                            ? 'border border-amber-200 bg-amber-50/50 text-slate-700 hover:bg-amber-100/70 dark:border-amber-500/30 dark:text-slate-200'
                            : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800/80 dark:bg-[#0E1528] dark:text-slate-200 dark:hover:bg-[#1E293B]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1">
                        {locked && <Lock className="h-3 w-3 shrink-0 text-amber-600" />}
                        <span className="truncate">
                          {p.label} · {p.hindiLabel}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </StudioAccordion>
          </div>

          {/* STEP 3A: STYLE -> QUICK (Reactions & Natural Talking Motion) */}
          <div className={studioStep === 'style' && styleSubTab === 'quick' ? 'block' : 'hidden'}>
          <StudioAccordion
            flat
            icon={<Sparkles className="h-4 w-4" />}
            accent="coral"
            title="Reaction & Motion"
            subtitle={getReactionPreset(controlledReaction).shortDesc}
            badge={getReactionPreset(controlledReaction).label}
            open={true}
            onToggle={() => toggleSection('reaction')}
          >
            <div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {REACTION_PRESETS.map((r) => {
                const active = controlledReaction === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setManualReactionOverride(true);
                      if (isEditingPartner) {
                        setDuet((prev) => ({ ...prev, partnerReaction: r.id }));
                      } else {
                        onSelectReaction(r.id);
                      }
                    }}
                    className={`min-h-[42px] truncate rounded-xl px-2 py-2 text-xs font-semibold transition-colors sm:px-2.5 ${
                      active
                        ? 'bg-[#FF4D3D] text-white shadow-sm'
                        : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800/80 dark:bg-[#0E1528] dark:text-slate-200 dark:hover:bg-[#1E293B]'
                    }`}
                  >
                    {r.label} · {r.hindiLabel}
                  </button>
                );
              })}
            </div>
            {/* 1-Tap Punchline Reaction Burst (Reaction + Live Meme SFX) */}
            <div className="mt-3 rounded-xl border border-amber-200/80 bg-amber-50/70 p-2.5 dark:border-amber-500/30 dark:bg-amber-500/10">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-950 dark:text-amber-100">
                  <Zap className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  1-Tap Punchline · रिएक्शन + SFX
                </p>
                <span className="text-[10px] font-medium text-amber-800/80 dark:text-amber-200/80">
                  {audioBuffer ? 'टाइमलाइन में सेव होगा' : 'लाइव टेस्ट'}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {(
                  [
                    { label: 'वाह!', reaction: 'love', sfx: 'airhorn' },
                    { label: 'अरे रुको!', reaction: 'angry', sfx: 'scratch' },
                    { label: 'शॉक्ड!', reaction: 'shocked', sfx: 'vine-boom' },
                    { label: 'हँसी!', reaction: 'laughing', sfx: 'laugh' },
                    { label: 'धमाका!', reaction: 'party', sfx: 'drum-roll' },
                  ] as Array<{ label: string; reaction: ReactionType; sfx: MemeSfxType }>
                ).map((punch) => (
                  <button
                    key={punch.label}
                    type="button"
                    onClick={() => {
                      if (isEditingPartner) {
                        setDuet((prev) => ({ ...prev, partnerReaction: punch.reaction }));
                      } else {
                        onSelectReaction(punch.reaction);
                      }
                      handleTriggerMemeSfx(punch.sfx, Boolean(audioBuffer));
                    }}
                    className="min-h-[38px] rounded-lg border border-amber-300/80 bg-white px-1 text-[11px] font-bold text-slate-900 shadow-xs transition-colors hover:bg-[#FF4D3D] hover:border-[#FF4D3D] hover:text-white active:scale-95 dark:border-amber-400/30 dark:bg-[#131B31] dark:text-amber-50 dark:hover:bg-[#FF4D3D]"
                  >
                    {punch.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-3.5 rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-slate-800/80 dark:bg-[#0E1528]">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    Talking Motion · बोलने पर फेस, बॉडी और हाथ
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Auto में कैरेक्टर और इमोशन के हिसाब से अपने-आप नेचुरल मूवमेंट होता है
                  </p>
                </div>
                <span className="rounded-lg bg-violet-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
                  {talkingMotionIntensity === 'auto'
                    ? 'Auto ON'
                    : talkingMotionIntensity === 'expressive'
                      ? 'Expressive'
                      : talkingMotionIntensity === 'normal'
                        ? 'Normal'
                        : 'Off'}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Talking motion intensity">
                {(
                  [
                    { id: 'auto', label: 'Auto' },
                    { id: 'normal', label: 'Normal' },
                    { id: 'expressive', label: 'Expressive' },
                    { id: 'off', label: 'Off' },
                  ] as const
                ).map((opt) => {
                  const selected = talkingMotionIntensity === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTalkingMotionIntensity(opt.id)}
                      className={`min-h-[36px] rounded-lg px-2 py-1.5 text-[11px] font-bold transition-colors ${
                        selected
                          ? 'bg-[#7C3AED] text-white shadow-sm'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#1E293B]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="mt-3 rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3 dark:border-emerald-500/30 dark:bg-emerald-500/10">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    Auto Dialogue Reactions · डायलॉग से रिएक्शन
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    {manualReactionOverride
                      ? 'मैनुअल रिएक्शन चालू है — Auto ON दबाने पर डायलॉग से रिएक्शन चलेगा'
                      : subtitles.length > 0
                        ? `${summarizeDialogueReactions(subtitles).length} वाक्य में ऑटो रिएक्शन मिला`
                        : 'बोलते हुए वाक्य (Hindi/Hinglish/English) के हिसाब से खुद रिएक्शन बदलेगा'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoDialogueReactions && !manualReactionOverride}
                  onClick={() => {
                    if (manualReactionOverride) {
                      setManualReactionOverride(false);
                      setAutoDialogueReactions(true);
                    } else {
                      setAutoDialogueReactions((v) => !v);
                    }
                  }}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-bold transition-colors ${
                    autoDialogueReactions && !manualReactionOverride
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#131B31] dark:text-slate-200'
                  }`}
                >
                  {manualReactionOverride ? 'Manual' : autoDialogueReactions ? 'Auto ON' : 'Off'}
                </button>
              </div>
            </div>
          </div>
          </StudioAccordion>
          </div>

          {/* STEP 2B: VOICE -> MIC / UPLOAD (Recording, Duet Dialogues & Audio File) */}
          <div id="studio-record-section" className={`scroll-mt-20 ${studioStep === 'voice' && voiceSubTab === 'record' ? 'block' : 'hidden'}`}>
          <StudioAccordion
            flat
            icon={<Mic className="h-4 w-4" />}
            accent="coral"
            title={duet.enabled ? 'Duet Dialogues & Voice' : 'Record or Upload Audio'}
            subtitle={
              recState === 'ready'
                ? 'Audio synced & ready to preview'
                : `Record up to ${maxRecordingSec}s or upload MP3/WAV/M4A`
            }
            badge={
              recState === 'recording'
                ? 'REC'
                : recState === 'ready'
                  ? `Ready ${formatTimer(durationSec)}`
                  : ''
            }
            open={true}
            onToggle={() => toggleSection('voice')}
          >
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingAudio(true);
            }}
            onDragLeave={() => setIsDraggingAudio(false)}
            onDrop={handleAudioDrop}
            className={`rounded-xl border p-1 transition-colors ${
              isDraggingAudio ? 'border-[#FF4D3D] bg-[#FF4D3D]/5' : 'border-transparent'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  {duet.enabled
                    ? 'Duet Dialogues & Voice · दोनों के अलग-अलग डायलॉग'
                    : 'Voice & Audio Input'}
                </h2>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {isAnalyzingAudio || isStitchingDialogue
                    ? 'Stitching & syncing 3D lip-sync visemes...'
                    : recState === 'recording'
                      ? recordingForSpeaker
                        ? `Recording ${recordingForSpeaker === 'left' ? `Model 1 (${character.name})` : `Model 2 (${partnerCharacter.name})`} — बोलें!`
                        : 'Recording your voice — speak naturally'
                      : recState === 'paused'
                        ? 'Recording paused'
                        : recState === 'ready'
                          ? duet.enabled && dialogueTurns.length > 0
                            ? `${dialogueTurns.length} dialogue turns synced (${character.name} & ${partnerCharacter.name})`
                            : uploadedFileName
                              ? `Auto lip sync ready · ${uploadedFileName}`
                              : 'Voice ready — lip sync matched automatically'
                          : duet.enabled
                            ? 'Record or upload separate dialogues for Model 1 & Model 2'
                            : `Record up to ${maxRecordingSec}s or upload MP3/WAV/M4A`}
                </p>
              </div>
              <div className="font-mono-tabular text-sm font-semibold text-slate-900 shrink-0 dark:text-white">
                {formatTimer(recState === 'ready' ? playbackTime : recSeconds)} /{' '}
                {formatTimer(recState === 'ready' ? durationSec : maxRecordingSec)}
              </div>
            </div>

            {/* Duet Mode Switcher: Separate Dialogues (Recommended) vs Single Audio */}
            {duet.enabled && (
              <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-800/80 dark:bg-[#0E1528]">
                <button
                  type="button"
                  onClick={() => setDuetAudioMode('separate')}
                  className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-bold transition-colors ${
                    duetAudioMode === 'separate'
                      ? 'bg-slate-900 text-white shadow-sm dark:bg-[#7C3AED]'
                      : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#18223D] dark:hover:text-white'
                  }`}
                >
                  अलग-अलग डायलॉग ({dialogueTurns.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDuetAudioMode('single');
                    setDuet((prev) => ({ ...prev, dialogueSpans: undefined }));
                  }}
                  className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-bold transition-colors ${
                    duetAudioMode === 'single'
                      ? 'bg-slate-900 text-white shadow-sm dark:bg-[#7C3AED]'
                      : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#18223D] dark:hover:text-white'
                  }`}
                >
                  Single Audio (एक ऑडियो)
                </button>
              </div>
            )}

            {(isAnalyzingAudio || isStitchingDialogue) && (
              <div className="mt-3 flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 dark:bg-[#0E1528] dark:text-slate-200">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#FF4D3D]" />
                <span>
                  {isStitchingDialogue
                    ? 'Combining Model 1 & Model 2 dialogues with exact lip sync...'
                    : 'Generating automatic 3D lip-sync visemes from your audio...'}
                </span>
              </div>
            )}

            {/* Live Microphone VU Level Bar */}
            {(recState === 'recording' || recState === 'paused') && (
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#18223D]">
                <div
                  className="h-full rounded-full bg-[#FF4D3D] transition-all duration-75"
                  style={{ width: `${Math.max(4, Math.round(liveMicLevel * 100))}%` }}
                />
              </div>
            )}

            {/* SEPARATE 2-MODEL DIALOGUE STUDIO (When Duet Mode is Active + Separate Mode selected) */}
            {duet.enabled && duetAudioMode === 'separate' ? (
              <div className="mt-3.5 space-y-3">
                {recState === 'recording' || recState === 'paused' ? (
                  <div className="rounded-xl border border-[#FF4D3D]/30 bg-[#FF4D3D]/5 p-3">
                    <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                      {recordingForSpeaker === 'right'
                        ? `Recording Model 2 (Right): ${partnerCharacter.name}`
                        : `Recording Model 1 (Left): ${character.name}`}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                      बोलना खत्म होने पर Stop दबाएं — यह डायलॉग अपने आप टाइमलाइन में जुड़ जाएगा।
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleStopRecording}
                        className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-bold text-white hover:bg-slate-800 whitespace-nowrap dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
                      >
                        <Square className="h-4 w-4 fill-current" />
                        Stop &amp; Add Dialogue
                      </button>
                      {recorderRef.current?.canPause() && (
                        <button
                          type="button"
                          onClick={
                            recState === 'recording' ? handlePauseRecording : handleResumeRecording
                          }
                          className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#18223D]"
                        >
                          {recState === 'recording' ? (
                            <>
                              <Pause className="h-4 w-4" />
                              Pause
                            </>
                          ) : (
                            <>
                              <Play className="h-4 w-4" />
                              Resume
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          recorderRef.current?.discard();
                          recorderRef.current = null;
                          recordingForSpeakerRef.current = null;
                          setRecordingForSpeaker(null);
                          setLiveMicLevel(0);
                          setRecState(dialogueTurns.length > 0 ? 'ready' : 'idle');
                        }}
                        aria-label="Cancel this turn"
                        className="flex h-[46px] w-[46px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-red-50 hover:text-red-600 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-300 dark:hover:bg-red-500/15 dark:hover:text-red-400"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* 2 Separate Big Record Buttons (Model 1 vs Model 2) */}
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        disabled={isStitchingDialogue}
                        onClick={() => void handleStartDialogueRecording('left')}
                        className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white shadow-sm transition-transform hover:bg-slate-800 active:scale-[0.98] disabled:opacity-50 sm:text-sm dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
                      >
                        <Mic className="h-4 w-4 shrink-0" />
                        <span className="truncate">Record Left 1 · {character.name}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isStitchingDialogue}
                        onClick={() => void handleStartDialogueRecording('right')}
                        className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-4 text-xs font-bold text-white shadow-sm transition-transform hover:bg-[#EA3E2E] active:scale-[0.98] disabled:opacity-50 sm:text-sm"
                      >
                        <Mic className="h-4 w-4 shrink-0" />
                        <span className="truncate">Record Right 2 · {partnerCharacter.name}</span>
                      </button>
                    </div>

                    {/* 2 Separate Audio Upload Buttons (MP3 / WAV / M4A) */}
                    <div className="grid grid-cols-2 gap-2">
                      <label className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-bold text-slate-800 hover:bg-slate-100 dark:border-slate-800/80 dark:bg-[#0E1528] dark:text-slate-100 dark:hover:bg-[#1E293B]">
                        <Upload className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">Upload 1 ({character.name})</span>
                        <input
                          type="file"
                          accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.aac"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) void handleUploadDialogueAudio('left', f);
                          }}
                          className="hidden"
                        />
                      </label>
                      <label className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#FF4D3D]/30 bg-[#FF4D3D]/5 px-2.5 text-[11px] font-bold text-[#FF4D3D] hover:bg-[#FF4D3D]/10">
                        <Upload className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">Upload 2 ({partnerCharacter.name})</span>
                        <input
                          type="file"
                          accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.aac"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) void handleUploadDialogueAudio('right', f);
                          }}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </>
                )}

                {/* Recorded Dialogue Script Timeline (Turn 1, Turn 2, Turn 3...) */}
                {dialogueTurns.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-3.5 text-center dark:border-slate-800/80 dark:bg-[#0E1528]/70">
                    <MessageSquare className="mx-auto h-5 w-5 text-slate-400" />
                    <p className="mt-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                      पहले Model 1 का डायलॉग रिकॉर्ड करें, फिर Model 2 का जवाब रिकॉर्ड करें!
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      आप हर डायलॉग की आवाज़ (Normal / Cute / Cartoon / Deep) भी अलग-अलग बदल सकते हैं।
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        Dialogue Order · बातचीत का क्रम ({dialogueTurns.length} turns)
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleClearAllDialogueTurns()}
                        className="text-[11px] font-semibold text-red-600 hover:underline"
                      >
                        Clear All
                      </button>
                    </div>
                    <div className="max-h-64 space-y-2 overflow-y-auto pr-0.5">
                      {dialogueTurns.map((turn, idx) => {
                        const isLeft = turn.speaker === 'left';
                        const speakerName = isLeft ? character.name : partnerCharacter.name;
                        const span = duet.dialogueSpans?.[idx];
                        return (
                          <div
                            key={turn.id}
                            className={`rounded-xl border p-2.5 ${
                              isLeft
                                ? 'border-slate-200 bg-slate-50/80 dark:border-slate-800/80 dark:bg-[#0E1528]/80'
                                : 'border-[#FF4D3D]/30 bg-[#FF4D3D]/5'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <span
                                  className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-extrabold text-white ${
                                    isLeft ? 'bg-slate-900' : 'bg-[#FF4D3D]'
                                  }`}
                                >
                                  #{idx + 1} {isLeft ? 'Left 1' : 'Right 2'}
                                </span>
                                <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                                  {speakerName}
                                </span>
                                <span className="font-mono-tabular shrink-0 text-[10px] text-slate-500 dark:text-slate-400">
                                  · {turn.durationSec.toFixed(1)}s
                                </span>
                              </div>
                              <div className="flex items-center gap-1">
                                {span && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleSeek(span.startSec);
                                      void handlePlay();
                                    }}
                                    title="Play from this dialogue"
                                    aria-label="Play from this dialogue"
                                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#1E293B]"
                                  >
                                    <Play className="h-3 w-3 fill-current" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={idx === 0 || isStitchingDialogue}
                                  onClick={() => void handleMoveDialogueTurn(idx, -1)}
                                  aria-label="Move dialogue up"
                                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-300 dark:hover:bg-[#1E293B]"
                                >
                                  <ChevronUp className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === dialogueTurns.length - 1 || isStitchingDialogue}
                                  onClick={() => void handleMoveDialogueTurn(idx, 1)}
                                  aria-label="Move dialogue down"
                                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-300 dark:hover:bg-[#1E293B]"
                                >
                                  <ChevronDown className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={isStitchingDialogue}
                                  onClick={() => void handleRemoveDialogueTurn(turn.id)}
                                  aria-label="Delete dialogue"
                                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-400 dark:hover:border-red-500/40 dark:hover:bg-red-500/15 dark:hover:text-red-400"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            {/* Per-Turn Speaker Toggle + Independent Voice FX + Optional Subtitle Text */}
                            <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-12">
                              <button
                                type="button"
                                disabled={isStitchingDialogue}
                                onClick={() =>
                                  void handleUpdateDialogueTurn(turn.id, {
                                    speaker: isLeft ? 'right' : 'left',
                                  })
                                }
                                className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-bold text-slate-700 hover:bg-slate-100 sm:col-span-3 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#1E293B]"
                              >
                                <ArrowLeftRight className="h-3 w-3 shrink-0" />
                                <span className="truncate">{isLeft ? 'Switch → 2' : 'Switch → 1'}</span>
                              </button>
                              <select
                                aria-label="Voice effect for this dialogue"
                                value={turn.voiceEffect}
                                disabled={isStitchingDialogue}
                                onChange={(e) =>
                                  void handleUpdateDialogueTurn(turn.id, {
                                    voiceEffect: e.target.value as VoiceEffectType,
                                  })
                                }
                                className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-800 sm:col-span-4 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100"
                              >
                                {VOICE_EFFECT_PRESETS.map((fx) => (
                                  <option key={fx.id} value={fx.id}>
                                    Voice: {fx.label}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="text"
                                value={turn.transcriptText ?? ''}
                                onChange={(e) =>
                                  void handleUpdateDialogueTurn(turn.id, {
                                    transcriptText: e.target.value,
                                  })
                                }
                                placeholder="Subtitle text (optional)..."
                                className="col-span-2 min-h-[34px] rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none sm:col-span-5 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#8B5CF6]"
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Full Duet Playback Bar */}
                    {recState === 'ready' && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={isPlaying ? handlePausePlayback : handlePlay}
                          className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-5 text-sm font-bold text-white shadow-sm hover:bg-[#EA3E2E] sm:w-auto sm:flex-1"
                        >
                          {isPlaying ? (
                            <>
                              <Pause className="h-4 w-4 fill-current" />
                              Pause Duet
                            </>
                          ) : (
                            <>
                              <Play className="h-4 w-4 fill-current" />
                              Play Full Duet · पूरा सुनें
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={handleRestartPlayback}
                          title="Restart Duet"
                          aria-label="Restart Duet"
                          className="flex h-[46px] w-[46px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]"
                        >
                          <RotateCcw className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={handleStopPlayback}
                          title="Stop Duet"
                          aria-label="Stop Duet"
                          className="flex h-[46px] w-[46px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]"
                        >
                          <Square className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              /* SOLO OR SINGLE-AUDIO RECORDING & PLAYBACK CONTROLS (Mobile-Responsive!) */
              <div className="mt-4">
                {recState === 'idle' && (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <button
                      type="button"
                      disabled={isAnalyzingAudio}
                      onClick={() => void handleStartRecording(false)}
                      className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-5 text-sm font-bold text-white shadow-sm transition-transform hover:bg-[#EA3E2E] active:scale-[0.98] disabled:opacity-50 whitespace-nowrap"
                    >
                      <Mic className="h-5 w-5" />
                      Record Voice
                    </button>
                    <label className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-900 bg-slate-900 px-5 text-sm font-bold text-white transition-colors hover:bg-slate-800 whitespace-nowrap dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]">
                      <Upload className="h-4 w-4" />
                      Upload Audio (Auto Lip Sync)
                      <input
                        type="file"
                        accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.aac"
                        onChange={handleUploadAudioFile}
                        className="hidden"
                      />
                    </label>
                  </div>
                )}

                {(recState === 'recording' || recState === 'paused') && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleStopRecording}
                      className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 text-sm font-bold text-white hover:bg-slate-800 whitespace-nowrap dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
                    >
                      <Square className="h-4 w-4 fill-current" />
                      Stop Recording
                    </button>
                    {recorderRef.current?.canPause() && (
                      <button
                        type="button"
                        onClick={
                          recState === 'recording' ? handlePauseRecording : handleResumeRecording
                        }
                        className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#18223D]"
                      >
                        {recState === 'recording' ? (
                          <>
                            <Pause className="h-4 w-4" />
                            Pause
                          </>
                        ) : (
                          <>
                            <Play className="h-4 w-4" />
                            Resume
                          </>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleDeleteRecording}
                      aria-label="Discard recording"
                      className="flex h-[48px] w-[48px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-300 dark:hover:border-red-500/40 dark:hover:bg-red-500/15 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}

                {recState === 'ready' && (
                  <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                    {/* Synchronized Play / Pause (Full-width on mobile!) */}
                    <button
                      type="button"
                      onClick={isPlaying ? handlePausePlayback : handlePlay}
                      className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-5 text-sm font-bold text-white shadow-sm hover:bg-[#EA3E2E] whitespace-nowrap sm:w-auto sm:flex-1"
                    >
                      {isPlaying ? (
                        <>
                          <Pause className="h-4 w-4 fill-current" />
                          Pause Talking
                        </>
                      ) : (
                        <>
                          <Play className="h-4 w-4 fill-current" />
                          {playbackTime > 0.1 && playbackTime < durationSec - 0.1
                            ? 'Resume'
                            : 'Play Talking'}
                        </>
                      )}
                    </button>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleRestartPlayback}
                        title="Restart playback"
                        aria-label="Restart playback"
                        className="flex h-[44px] w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]"
                      >
                        <RotateCcw className="h-4 w-4" />
                      </button>

                      <button
                        type="button"
                        onClick={handleStopPlayback}
                        title="Stop playback"
                        aria-label="Stop playback"
                        className="flex h-[44px] w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]"
                      >
                        <Square className="h-4 w-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleStartRecording(false)}
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap sm:flex-none dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#18223D]"
                      >
                        <Mic className="h-4 w-4 text-[#FF4D3D]" />
                        Re-record
                      </button>

                      <label className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap sm:flex-none dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#18223D]">
                        <Upload className="h-4 w-4 text-slate-700 dark:text-slate-200" />
                        Upload
                        <input
                          type="file"
                          accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.aac"
                          onChange={handleUploadAudioFile}
                          className="hidden"
                        />
                      </label>

                      <button
                        type="button"
                        onClick={handleDeleteRecording}
                        title="Delete audio"
                        aria-label="Delete audio"
                        className="flex h-[44px] w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-300 dark:hover:border-red-500/40 dark:hover:bg-red-500/15 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Scrubber & Volume Bar when Audio is Recorded */}
            {recState === 'ready' && durationSec > 0 && (
              <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center dark:border-slate-800">
                <input
                  type="range"
                  min={0}
                  max={durationSec}
                  step={0.02}
                  value={Math.min(playbackTime, durationSec)}
                  onChange={(e) => handleSeek(Number(e.target.value))}
                  aria-label="Audio timeline scrubber"
                  className="h-2 flex-1 cursor-pointer accent-[#FF4D3D]"
                />
                <div className="flex items-center gap-2 sm:w-36">
                  <button
                    type="button"
                    onClick={() => setIsMuted((m) => !m)}
                    aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#1E293B]"
                  >
                    {isMuted || volume === 0 ? (
                      <VolumeX className="h-4 w-4" />
                    ) : (
                      <Volume2 className="h-4 w-4" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => {
                      setIsMuted(false);
                      setVolume(Number(e.target.value));
                    }}
                    aria-label="Playback volume"
                    className="h-1.5 flex-1 cursor-pointer accent-slate-900"
                  />
                </div>
              </div>
            )}

            {/* Graceful Microphone / Audio Error */}
            {micError && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{micError}</span>
              </div>
            )}
          </div>
          </StudioAccordion>
          </div>

          {/* STEP 2A: VOICE -> AI VOICE (TTS: Text to Talking 3D Avatar) */}
          <div id="studio-tts-section" className={`scroll-mt-20 ${studioStep === 'voice' && voiceSubTab === 'tts' ? 'block' : 'hidden'}`}>
          <StudioAccordion
            flat
            icon={<MessageSquare className="h-4 w-4" />}
            accent="indigo"
            title="AI Voice (Text to Speech)"
            subtitle="Type Hindi, Hinglish or English to make your character speak"
            badge={activeAudioSource === 'tts' ? 'Ready' : ''}
            open={true}
            onToggle={() => toggleSection('tts')}
          >
            <div className="-mx-1">
              <TextToSpeechAvatarPanel
                isSignedIn={Boolean(userUid)}
                wallet={wallet}
                characters={allAvailableCharacters}
                selectedCharacter={character}
                reaction={reaction}
                onSelectCharacter={(chosen) => {
                  setCustomGlbUrl(undefined);
                  onSelectCharacter(chosen);
                  setEditingSlot('primary');
                }}
                onOpenModelPicker={() => openModelPicker('primary')}
                onOpenPlans={onOpenPlans}
                onAudioGenerated={async (mp3Blob, meta) => {
                  handleStopPlayback();
                  recorderRef.current?.discard();
                  recorderRef.current = null;
                  if (duet.enabled && duetAudioMode === 'separate') {
                    setDuetAudioMode('single');
                    setDuet((prev) => ({ ...prev, dialogueSpans: undefined }));
                  }
                  setActiveAudioSource('tts');
                  await ingestAudioBlob(mp3Blob, 0, '', true, {
                    autoPlayLipSync: true,
                  });
                  setProjectTitle(`${character.name} · ${meta.voiceName}`);
                  revealMobilePreviewIfNeeded();
                }}
                hasAudioReady={Boolean(audioBuffer && audioUrl)}
                activeAudioSource={activeAudioSource}
                isPlaying={isPlaying}
                playbackTime={playbackTime}
                durationSec={durationSec}
                playbackError={micError}
                onPlay={() => {
                  revealMobilePreviewIfNeeded();
                  void handlePlay();
                }}
                onPause={handlePausePlayback}
                onRestart={() => {
                  revealMobilePreviewIfNeeded();
                  void handleRestartPlayback();
                }}
                onSeek={handleSeek}
                isExporting={isExporting}
                exportProgress={exportProgress}
                hasEnoughVideoCredits={hasEnoughVideoCredits}
                videoCreditCost={videoCreditCost}
                onExportVideo={() => void handleGenerateVideo()}
                exportedVideoUrl={exportedVideoUrl}
                exportedExtension={exportedVideo?.extension}
                onDownloadVideo={handleDownloadVideo}
              />
              {/* Ready-Made Hindi / Hinglish Script Ideas */}
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800/80 dark:bg-[#0E1528]">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                    <Sparkles className="h-3.5 w-3.5 text-[#7C3AED]" />
                    रेडी स्क्रिप्ट आइडिया · Hindi / Hinglish Scripts
                  </p>
                  <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                    Copy या Pose सेट करें
                  </span>
                </div>
                <div className="grid max-h-[250px] grid-cols-1 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-2">
                  {SCRIPT_IDEA_PRESETS.map((idea) => {
                    const isCopied = copiedScriptId === idea.id;
                    return (
                      <div
                        key={idea.id}
                        className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-[#131B31]"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1.5">
                            <p className="truncate text-[11px] font-bold text-slate-900 dark:text-white">
                              {idea.title}
                            </p>
                            <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {idea.category}
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                            {idea.text}
                          </p>
                        </div>
                        <div className="mt-2 flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(idea.text).catch(() => {});
                              setCopiedScriptId(idea.id);
                              window.setTimeout(() => {
                                setCopiedScriptId((prev) => (prev === idea.id ? null : prev));
                              }, 1600);
                            }}
                            className={`inline-flex min-h-[30px] flex-1 items-center justify-center gap-1 rounded-md px-2 text-[10px] font-bold transition-colors ${
                              isCopied
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]'
                            }`}
                          >
                            {isCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                            {isCopied ? 'Copied!' : 'Copy'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (isEditingPartner) {
                                setDuet((prev) => ({
                                  ...prev,
                                  partnerAction: idea.suggestedAction,
                                  partnerProp: idea.suggestedProp,
                                  partnerReaction: idea.suggestedReaction,
                                }));
                              } else {
                                setAction(idea.suggestedAction);
                                setProp(idea.suggestedProp);
                                onSelectReaction(idea.suggestedReaction);
                              }
                              setSuggestedScript(idea.text);
                            }}
                            className="inline-flex min-h-[30px] items-center justify-center rounded-md border border-slate-200 bg-slate-50 px-2.5 text-[10px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-200 dark:hover:bg-[#1E293B]"
                          >
                            Apply Pose
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </StudioAccordion>
          </div>

            {/* STEP 4A: EXPORT -> VIDEO */}
            {studioStep === 'export' && exportSubTab === 'video' && (
              <div className="space-y-5">
                <div className="sm:hidden">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Clip Title
                  </label>
                  <input
                    type="text"
                    value={projectTitle}
                    onChange={(e) => setProjectTitle(e.target.value.slice(0, 120))}
                    placeholder="My talking video..."
                    className="mt-1.5 min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#0E1528] dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Video Aspect Ratio
                  </label>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: '9:16', label: '9:16', sub: 'Reels / Status' },
                        { id: '1:1', label: '1:1', sub: 'Square Feed' },
                        { id: '16:9', label: '16:9', sub: 'YouTube / Wide' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAspectRatio(opt.id)}
                        className={`min-h-[54px] rounded-xl border px-3 py-2 text-left transition-colors ${
                          aspectRatio === opt.id
                            ? 'border-slate-900 bg-slate-900 text-white dark:bg-[#7C3AED]'
                            : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#18223D]'
                        }`}
                      >
                        <div className="font-mono-tabular text-sm font-bold">{opt.label}</div>
                        <div
                          className={`text-[11px] ${
                            aspectRatio === opt.id ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {opt.sub}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Export Resolution
                  </label>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: '720p', label: '720p Standard', sub: 'Faster on mobile' },
                        { id: '1080p', label: '1080p Full HD', sub: 'Sharpest detail' },
                      ] as const
                    ).map((q) => (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => setExportQuality(q.id)}
                        className={`min-h-[52px] rounded-xl border px-3 py-2 text-left transition-colors ${
                          exportQuality === q.id
                            ? 'border-slate-900 bg-slate-900 text-white dark:bg-[#7C3AED]'
                            : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#18223D]'
                        }`}
                      >
                        <div className="text-xs font-bold">{q.label}</div>
                        <div
                          className={`text-[11px] ${
                            exportQuality === q.id ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {q.sub}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Credit Cost & Generate Video CTA */}
                <div className="space-y-3">
                  {wallet && (
                    <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs dark:border-slate-800/80 dark:bg-[#0E1528]">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        Export cost:{' '}
                        <strong className="font-mono-tabular">{videoCreditCost} credits</strong>
                      </span>
                      <span className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                        Available: {wallet.availableCredits} cr ({wallet.planName})
                      </span>
                    </div>
                  )}

                  {!hasEnoughVideoCredits && wallet && onOpenPlans && (
                    <InsufficientCreditsNotice
                      availableCredits={wallet.availableCredits}
                      requiredCredits={videoCreditCost}
                      resetDescription={wallet.resetDescription}
                      onUpgrade={onOpenPlans}
                    />
                  )}

                  <button
                    type="button"
                    disabled={
                      hasEnoughVideoCredits ? !audioBuffer || isExporting : false
                    }
                    onClick={handleGenerateVideo}
                    className={`inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold shadow-sm transition-colors ${
                      !hasEnoughVideoCredits
                        ? 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]'
                        : 'bg-[#FF4D3D] text-white hover:bg-[#EA3E2E] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500'
                    }`}
                  >
                    {!hasEnoughVideoCredits ? (
                      <>
                        <Lock className="h-4 w-4 text-amber-400" />
                        Buy Credits / Upgrade Plan
                      </>
                    ) : isExporting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Generating Video ({exportProgress}%)
                      </>
                    ) : (
                      <>
                        <Film className="h-4 w-4" />
                        Generate Video ({videoCreditCost} cr)
                      </>
                    )}
                  </button>
                  {hasEnoughVideoCredits && !audioBuffer && (
                    <p className="text-center text-xs text-slate-500 dark:text-slate-400">
                      Record your voice first to enable video export.
                    </p>
                  )}
                </div>

                {/* Export Progress Bar with Clean Cancel Button */}
                {isExporting && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800/80 dark:bg-[#0E1528]">
                    <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                      <span className="truncate">{exportStage}</span>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-mono-tabular font-bold">{exportProgress}%</span>
                        <button
                          type="button"
                          onClick={handleCancelExport}
                          className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#1E293B]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                      <div
                        className="h-full rounded-full bg-[#FF4D3D] transition-all duration-150"
                        style={{ width: `${exportProgress}%` }}
                      />
                    </div>
                  </div>
                )}

                {exportError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                    <span>{exportError}</span>
                  </div>
                )}

                {/* Generated Video Preview, Download & Share */}
                {exportedVideo && exportedVideoUrl && (
                  <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800/80">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="h-4 w-4" />
                        Video ready
                      </span>
                      <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                        {exportedVideo.extension.toUpperCase()} · {exportedVideo.width}×
                        {exportedVideo.height} · {(exportedVideo.blob.size / (1024 * 1024)).toFixed(2)}{' '}
                        MB
                      </span>
                    </div>

                    <video
                      src={exportedVideoUrl}
                      controls
                      playsInline
                      className="max-h-72 w-full rounded-xl bg-slate-950 object-contain"
                    />

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={handleDownloadVideo}
                        className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 whitespace-nowrap dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
                      >
                        <Download className="h-4 w-4" />
                        Download {exportedVideo.extension.toUpperCase()}
                      </button>
                      <button
                        type="button"
                        onClick={handleShareVideo}
                        className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-900 hover:bg-slate-50 whitespace-nowrap dark:border-slate-800/80 dark:bg-[#131B31] dark:text-white dark:hover:bg-[#18223D]"
                      >
                        <Share2 className="h-4 w-4" />
                        Share Video
                      </button>
                    </div>

                    {shareFeedback && (
                      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">{shareFeedback}</p>
                    )}
                  </div>
                )}

                {recentExports.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800/80 dark:bg-[#0E1528]">
                    <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                      <History className="h-3.5 w-3.5 text-[#FF4D3D]" />
                      Recent Exports · हाल ही के वीडियो
                    </div>
                    <div className="space-y-1.5">
                      {recentExports.slice(0, 4).map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] dark:border-slate-800/80 dark:bg-[#131B31]"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-bold text-slate-900 dark:text-white">{item.title}</div>
                            <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                              {item.characterName} · {item.aspectRatio}
                            </div>
                          </div>
                          <span className="font-mono-tabular shrink-0 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                            {item.format.toUpperCase()} · {item.durationSec}s · {item.sizeMb}MB
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* #2 CHANNEL BRANDING & WATERMARK SYSTEM */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800/80 dark:bg-[#0E1528]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {isPaidUser ? (
                        <BadgeCheck className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <Lock className="h-4 w-4 text-amber-600" />
                      )}
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          Channel Branding &amp; Watermark
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {isPaidUser
                            ? 'Watermark-free unlocked — optionally stamp your own @Handle & PNG logo'
                            : 'Free plan exports include talk3d.online badge'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {!isPaidUser ? (
                    <div className="mt-3 flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 sm:flex-row sm:items-center sm:justify-between dark:border-amber-500/30 dark:bg-amber-500/10">
                      <span className="text-[11px] font-medium text-amber-950 dark:text-amber-100">
                        Upgrade to remove <strong>talk3d.online</strong> &amp; add your own channel logo/handle.
                      </span>
                      {onOpenPlans && (
                        <button
                          type="button"
                          onClick={onOpenPlans}
                          className="shrink-0 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
                        >
                          Unlock Pro
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="mt-3 space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800/80">
                      <input
                        type="text"
                        value={channelBranding.handleText}
                        onChange={(e) =>
                          setChannelBranding((prev) => ({
                            ...prev,
                            handleText: e.target.value.slice(0, 32),
                          }))
                        }
                        placeholder="@YourChannelHandle (leave blank for clean export)"
                        className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800/80 dark:bg-[#131B31] dark:text-white dark:focus:border-[#8B5CF6]"
                      />

                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex min-h-[38px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#1E293B]">
                          <Upload className="h-3.5 w-3.5" />
                          {channelBranding.logoDataUrl ? 'Change PNG Logo' : 'Upload Channel Logo'}
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={handleUploadBrandLogo}
                            className="hidden"
                          />
                        </label>
                        {channelBranding.logoDataUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setChannelBranding((prev) => ({ ...prev, logoDataUrl: null }))
                            }
                            className="min-h-[38px] rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-500/30 dark:bg-[#131B31] dark:hover:bg-red-500/15"
                          >
                            Remove Logo
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-4 gap-1.5">
                        {(
                          [
                            { id: 'top-left', label: 'Top L' },
                            { id: 'top-right', label: 'Top R' },
                            { id: 'bottom-left', label: 'Bot L' },
                            { id: 'bottom-right', label: 'Bot R' },
                          ] as Array<{ id: WatermarkCorner; label: string }>
                        ).map((pos) => (
                          <button
                            key={pos.id}
                            type="button"
                            onClick={() =>
                              setChannelBranding((prev) => ({ ...prev, corner: pos.id }))
                            }
                            className={`min-h-[34px] rounded-lg border text-[11px] font-semibold ${
                              channelBranding.corner === pos.id
                                ? 'border-slate-900 bg-slate-900 text-white dark:bg-[#7C3AED]'
                                : 'border-slate-200 bg-white text-slate-700 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200'
                            }`}
                          >
                            {pos.label}
                          </button>
                        ))}
                      </div>

                      <div>
                        <div className="flex justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          <span>Badge Opacity</span>
                          <span>{Math.round(channelBranding.opacity * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0.35}
                          max={1}
                          step={0.05}
                          value={channelBranding.opacity}
                          onChange={(e) =>
                            setChannelBranding((prev) => ({
                              ...prev,
                              opacity: Number(e.target.value),
                            }))
                          }
                          className="mt-1 h-1.5 w-full cursor-pointer accent-slate-900"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* #4 1-CLICK HD THUMBNAIL / POSTER MAKER (0 CREDITS) */}
                <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800/80 dark:bg-[#131B31]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Camera className="h-4 w-4 text-[#FF4D3D]" />
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          HD Thumbnail &amp; Poster Maker
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Instant PNG poster export (0 credits · uses current 3D pose &amp; VFX)
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 space-y-2.5">
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: '16:9', label: 'YouTube 16:9' },
                          { id: '9:16', label: 'Reels 9:16' },
                          { id: '1:1', label: 'Post 1:1' },
                        ] as Array<{ id: AspectRatio; label: string }>
                      ).map((ar) => (
                        <button
                          key={ar.id}
                          type="button"
                          onClick={() =>
                            setPosterConfig((prev) => ({ ...prev, aspectRatio: ar.id }))
                          }
                          className={`min-h-[36px] rounded-lg border px-2 text-[11px] font-bold ${
                            posterConfig.aspectRatio === ar.id
                              ? 'border-slate-900 bg-slate-900 text-white dark:bg-[#7C3AED]'
                              : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800/80 dark:bg-[#0E1528] dark:text-slate-200'
                          }`}
                        >
                          {ar.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        value={posterConfig.headline}
                        onChange={(e) =>
                          setPosterConfig((prev) => ({
                            ...prev,
                            headline: e.target.value.slice(0, 60),
                          }))
                        }
                        placeholder="Poster headline (e.g. बड़ा खुलासा!)"
                        className="min-h-[38px] rounded-lg border border-slate-200 px-2.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800/80 dark:text-white dark:focus:border-[#8B5CF6]"
                      />
                      <input
                        type="text"
                        value={posterConfig.badgeText}
                        onChange={(e) =>
                          setPosterConfig((prev) => ({
                            ...prev,
                            badgeText: e.target.value.slice(0, 20),
                          }))
                        }
                        placeholder="Corner badge (e.g. NEW / EP 01)"
                        className="min-h-[38px] rounded-lg border border-slate-200 px-2.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800/80 dark:text-white dark:focus:border-[#8B5CF6]"
                      />
                    </div>

                    <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={posterConfig.showCharacterName}
                        onChange={(e) =>
                          setPosterConfig((prev) => ({
                            ...prev,
                            showCharacterName: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 accent-[#FF4D3D]"
                      />
                      Show character name tag on poster
                    </label>

                    <button
                      type="button"
                      disabled={isGeneratingPoster || isExporting}
                      onClick={() => void handleDownloadPoster()}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-900 bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
                    >
                      {!hasActiveSubscription ? (
                        <>
                          <Lock className="h-4 w-4 text-amber-400" />
                          Subscribe to Download HD Poster PNG
                        </>
                      ) : isGeneratingPoster ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Rendering HD PNG...
                        </>
                      ) : (
                        <>
                          <Download className="h-4 w-4" />
                          Download HD Thumbnail PNG (Pro Included)
                        </>
                      )}
                    </button>

                    {posterNotice && (
                      <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">{posterNotice}</p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* STEP 1B: CAST -> LOOK & FX */}
            {studioStep === 'cast' && castSubTab === 'look' && (
              <div className="space-y-5">
                {/* #5 Live Wardrobe & Appearance Customizer */}
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Palette className="h-4 w-4 text-[#FF4D3D]" />
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          Wardrobe &amp; Look ({wardrobeTargetChar.name})
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Change outfit, hair, skin &amp; style live in 3D
                        </p>
                      </div>
                    </div>
                    {Object.keys(wardrobeTargetOverride).length > 0 && (
                      <button
                        type="button"
                        onClick={resetWardrobeOverride}
                        className="text-[11px] font-semibold text-red-600 hover:underline"
                      >
                        Reset Look
                      </button>
                    )}
                  </div>

                  <div className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800/80 dark:bg-[#0E1528]">
                    {/* 10 Real Layered 3D Outfits Selector */}
                    {wardrobeTargetChar.speciesGroup !== 'animal' && (
                      <div className="border-b border-slate-200 pb-3 dark:border-slate-800/80">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-900 dark:text-white">
                            <Shirt className="h-3.5 w-3.5 text-[#FF4D3D]" />
                            Real 3D Outfits · असली 3D कपड़े (10 Styles)
                          </span>
                          {!hasActiveSubscription && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200">
                              Subscription
                            </span>
                          )}
                        </div>
                        <div className="mt-2 grid grid-cols-2 gap-1.5">
                          {REAL_OUTFIT_PRESETS.map((outfit) => {
                            const activeOutfit: RealOutfitId =
                              wardrobeTargetOverride.realOutfitId ??
                              wardrobeTargetChar.realOutfitId ??
                              'default';
                            const isSelected = activeOutfit === outfit.id;
                            const isLocked = Boolean(
                              outfit.requiresSubscription && !hasActiveSubscription
                            );
                            return (
                              <button
                                key={outfit.id}
                                type="button"
                                onClick={() => {
                                  if (isLocked) {
                                    setSubscriptionNotice(
                                      `${outfit.label} (${outfit.hindiLabel}) real 3D outfit unlocks with Subscription.`
                                    );
                                    onOpenPlans?.();
                                    return;
                                  }
                                  setSubscriptionNotice(null);
                                  updateWardrobeOverride({
                                    realOutfitId: outfit.id,
                                    ...(outfit.id !== 'default'
                                      ? {
                                          outfitColor: outfit.primaryColor,
                                          outfitAccent: outfit.secondaryColor,
                                        }
                                      : {}),
                                  });
                                }}
                                className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition-colors ${
                                  isSelected
                                    ? 'border-slate-900 bg-slate-900 text-white dark:bg-[#7C3AED]'
                                    : isLocked
                                      ? 'border-amber-200 bg-amber-50/60 text-slate-800 hover:bg-amber-100/60 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-slate-100 dark:hover:bg-amber-500/20'
                                      : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#1E293B]'
                                }`}
                              >
                                <span
                                  className="h-4 w-4 shrink-0 rounded-full border border-white/60 shadow-xs"
                                  style={{ backgroundColor: outfit.primaryColor }}
                                />
                                <span className="min-w-0 flex-1 truncate text-[11px] font-semibold">
                                  {outfit.label}
                                  <span
                                    className={`block truncate text-[10px] font-normal ${
                                      isSelected ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                                    }`}
                                  >
                                    {outfit.hindiLabel}
                                  </span>
                                </span>
                                {isLocked && (
                                  <Lock className="h-3 w-3 shrink-0 text-amber-600" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div>
                      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        <span>Outfit / Body Color</span>
                        <input
                          type="color"
                          value={wardrobeTargetChar.outfitColor}
                          onChange={(e) =>
                            updateWardrobeOverride({ outfitColor: e.target.value })
                          }
                          aria-label="Custom outfit color"
                          className="h-6 w-8 cursor-pointer rounded border border-slate-200 dark:border-slate-800/80"
                        />
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {WARDROBE_OUTFIT_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => updateWardrobeOverride({ outfitColor: hex })}
                            aria-label={`Outfit color ${hex}`}
                            className={`h-7 w-7 rounded-full border-2 ${
                              wardrobeTargetChar.outfitColor.toUpperCase() === hex.toUpperCase()
                                ? 'border-slate-900 scale-110'
                                : 'border-white shadow-xs'
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        <span>Accent / Trim Color</span>
                        <input
                          type="color"
                          value={wardrobeTargetChar.outfitAccent}
                          onChange={(e) =>
                            updateWardrobeOverride({ outfitAccent: e.target.value })
                          }
                          aria-label="Custom accent color"
                          className="h-6 w-8 cursor-pointer rounded border border-slate-200 dark:border-slate-800/80"
                        />
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {WARDROBE_OUTFIT_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => updateWardrobeOverride({ outfitAccent: hex })}
                            aria-label={`Accent color ${hex}`}
                            className={`h-7 w-7 rounded-full border-2 ${
                              wardrobeTargetChar.outfitAccent.toUpperCase() === hex.toUpperCase()
                                ? 'border-slate-900 scale-110'
                                : 'border-white shadow-xs'
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        <span>Hair / Crest Color</span>
                        <input
                          type="color"
                          value={wardrobeTargetChar.hairColor}
                          onChange={(e) =>
                            updateWardrobeOverride({ hairColor: e.target.value })
                          }
                          aria-label="Custom hair color"
                          className="h-6 w-8 cursor-pointer rounded border border-slate-200 dark:border-slate-800/80"
                        />
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {WARDROBE_HAIR_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => updateWardrobeOverride({ hairColor: hex })}
                            aria-label={`Hair color ${hex}`}
                            className={`h-7 w-7 rounded-full border-2 ${
                              wardrobeTargetChar.hairColor.toUpperCase() === hex.toUpperCase()
                                ? 'border-slate-900 scale-110'
                                : 'border-white shadow-xs'
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        <span>Skin / Fur Tone</span>
                        <input
                          type="color"
                          value={wardrobeTargetChar.skinColor}
                          onChange={(e) =>
                            updateWardrobeOverride({ skinColor: e.target.value })
                          }
                          aria-label="Custom skin tone"
                          className="h-6 w-8 cursor-pointer rounded border border-slate-200 dark:border-slate-800/80"
                        />
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {WARDROBE_SKIN_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => updateWardrobeOverride({ skinColor: hex })}
                            aria-label={`Skin tone ${hex}`}
                            className={`h-7 w-7 rounded-full border-2 ${
                              wardrobeTargetChar.skinColor.toUpperCase() === hex.toUpperCase()
                                ? 'border-slate-900 scale-110'
                                : 'border-white shadow-xs'
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </div>

                    {wardrobeTargetChar.customRig && wardrobeTargetChar.speciesGroup === 'human' && (
                      <div className="space-y-2 border-t border-slate-200 pt-2.5 dark:border-slate-800/80">
                        <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                          Custom 3D Model Style Controls
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            aria-label="Model gender"
                            value={
                              wardrobeTargetOverride.gender ??
                              wardrobeTargetChar.customRig.traits.gender ??
                              'male'
                            }
                            onChange={(e) =>
                              updateWardrobeOverride({
                                gender: e.target.value as CustomCharacterGender,
                              })
                            }
                            className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100"
                          >
                            <option value="female">Female Style</option>
                            <option value="male">Male Style</option>
                          </select>
                          <select
                            aria-label="Model outfit style"
                            value={
                              wardrobeTargetOverride.outfitType ??
                              wardrobeTargetChar.customRig.traits.outfitType ??
                              'tshirt'
                            }
                            onChange={(e) =>
                              updateWardrobeOverride({
                                outfitType: e.target.value as CustomOutfitType,
                              })
                            }
                            className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100"
                          >
                            <option value="tshirt">T-Shirt</option>
                            <option value="hoodie">Hoodie</option>
                            <option value="shirt">Formal Shirt</option>
                            <option value="jacket">Jacket</option>
                            <option value="dress">Dress / Gown</option>
                            <option value="kurta">Kurta</option>
                            <option value="suit">Suit</option>
                            <option value="sportswear">Sportswear</option>
                          </select>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            aria-label="Model hairstyle"
                            value={
                              wardrobeTargetOverride.hairPreset ??
                              wardrobeTargetChar.customRig.traits.hairPreset ??
                              'short_side_part'
                            }
                            onChange={(e) =>
                              updateWardrobeOverride({
                                hairPreset: e.target.value as CustomHairPreset,
                              })
                            }
                            className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100"
                          >
                            <option value="short_side_part">Short Side Part</option>
                            <option value="quiff">Quiff</option>
                            <option value="curly">Curly</option>
                            <option value="long_wavy">Long Wavy</option>
                            <option value="long_straight">Long Straight</option>
                            <option value="bob">Bob Cut</option>
                            <option value="ponytail">Ponytail</option>
                            <option value="bun">Bun</option>
                            <option value="bald">Bald</option>
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              updateWardrobeOverride({
                                hasGlasses: !(
                                  wardrobeTargetOverride.hasGlasses ??
                                  wardrobeTargetChar.customRig?.traits.hasGlasses ??
                                  false
                                ),
                              })
                            }
                            className={`min-h-[36px] rounded-lg border px-2 text-xs font-semibold ${
                              wardrobeTargetOverride.hasGlasses ??
                              wardrobeTargetChar.customRig.traits.hasGlasses
                                ? 'border-slate-900 bg-slate-900 text-white dark:bg-[#7C3AED]'
                                : 'border-slate-200 bg-white text-slate-700 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200'
                            }`}
                          >
                            Glasses:{' '}
                            {wardrobeTargetOverride.hasGlasses ??
                            wardrobeTargetChar.customRig.traits.hasGlasses
                              ? 'ON'
                              : 'OFF'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* #3 Pro Video Effects (Color Filters, Particle VFX & Camera Shake / Punch Zoom) */}
                <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-[#FF4D3D]" />
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Pro Color Grading &amp; VFX
                    </p>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Applied live on 3D stage and baked into video &amp; HD posters.
                  </p>

                  <div className="mt-2.5 grid grid-cols-3 gap-2">
                    {VIDEO_COLOR_FILTERS.map((flt) => {
                      const active = cameraFx.colorFilter === flt.id;
                      return (
                        <button
                          key={flt.id}
                          type="button"
                          onClick={() =>
                            setCameraFx((prev) => ({
                              ...prev,
                              colorFilter: flt.id as VideoColorFilter,
                            }))
                          }
                          className={`overflow-hidden rounded-xl border text-left transition-all ${
                            active
                              ? 'border-slate-900 ring-2 ring-slate-900/15'
                              : 'border-slate-200 hover:border-slate-300 dark:border-slate-800/80 dark:hover:border-slate-600'
                          }`}
                        >
                          <div className="h-6 w-full" style={{ background: flt.swatch }} />
                          <div className="bg-white px-2 py-1.5 text-[11px] font-bold text-slate-800 truncate dark:bg-[#131B31] dark:text-slate-100">
                            {flt.label}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <p className="mt-3 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Particle VFX Overlay
                  </p>
                  <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                    {PARTICLE_EFFECTS.map((pt) => {
                      const active = cameraFx.particleEffect === pt.id;
                      return (
                        <button
                          key={pt.id}
                          type="button"
                          onClick={() =>
                            setCameraFx((prev) => ({
                              ...prev,
                              particleEffect: pt.id as ParticleEffectType,
                            }))
                          }
                          className={`min-h-[36px] rounded-lg border px-2 text-[11px] font-semibold ${
                            active
                              ? 'border-[#FF4D3D] bg-[#FF4D3D] text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]'
                          }`}
                        >
                          {pt.label} · {pt.hindiLabel}
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setCameraFx((prev) => ({ ...prev, cameraShake: !prev.cameraShake }))
                      }
                      className={`min-h-[42px] rounded-xl border px-3 text-xs font-bold transition-colors ${
                        cameraFx.cameraShake
                          ? 'border-slate-900 bg-slate-900 text-white dark:bg-[#7C3AED]'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]'
                      }`}
                    >
                      Camera Shake: {cameraFx.cameraShake ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setCameraFx((prev) => ({ ...prev, punchZoom: !prev.punchZoom }))
                      }
                      className={`min-h-[42px] rounded-xl border px-3 text-xs font-bold transition-colors ${
                        cameraFx.punchZoom
                          ? 'border-slate-900 bg-slate-900 text-white dark:bg-[#7C3AED]'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]'
                      }`}
                    >
                      Punch Zoom: {cameraFx.punchZoom ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* PRO: DUET CAMERA, TIMELINE DIRECTOR, OVERLAYS & PRESETS */}
            {studioStep === 'pro' && (
              <div className="space-y-4">
                {/* 2-Character Dialogue / Comedy Fight Mode Card */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800/80 dark:bg-[#0E1528]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Users className="h-4 w-4 text-[#FF4D3D]" />
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          2-Character Dialogue Mode · दो मॉडल एक साथ
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Comedy fight or duet — both characters react &amp; take turns speaking!
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={duet.enabled}
                      onClick={() => {
                        if (duet.enabled) {
                          setDuet((prev) => ({ ...prev, enabled: false }));
                          setEditingSlot('primary');
                        } else {
                          openModelPicker('partner');
                        }
                      }}
                      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                        duet.enabled ? 'bg-[#FF4D3D]' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform dark:bg-[#131B31] ${
                          duet.enabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {duet.enabled && (
                    <div className="mt-3 space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800/80">
                      <button
                        type="button"
                        onClick={() => openModelPicker('partner')}
                        className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-4 text-xs font-bold text-white shadow-sm hover:bg-[#EA3E2E]"
                      >
                        <Users className="h-4 w-4" />
                        Choose 2nd Model ({partnerCharacter.name}) · दूसरा मॉडल चुनें
                      </button>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            Partner Character (Right)
                          </label>
                          <select
                            value={duet.partnerCharacterId}
                            onChange={(e) =>
                              setDuet((prev) => ({ ...prev, partnerCharacterId: e.target.value }))
                            }
                            className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-white"
                          >
                            {allAvailableCharacters.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name} · {c.emotionLabel}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            Who Speaks · कौन बोलेगा
                          </label>
                          <select
                            value={duet.speakerMode}
                            onChange={(e) =>
                              setDuet((prev) => ({
                                ...prev,
                                speakerMode: e.target.value as DuetSpeakerMode,
                              }))
                            }
                            className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-white"
                          >
                            <option value="auto-alternate">Auto Alternate (बारी-बारी)</option>
                            <option value="left">Left Speaks Only</option>
                            <option value="right">Right Speaks Only</option>
                            <option value="both">Both Together</option>
                          </select>
                        </div>
                      </div>

                      {duet.speakerMode === 'auto-alternate' && (
                        <div>
                          <div className="flex justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            <span>Switch Speaker Every</span>
                            <span className="font-mono-tabular">{duet.turnIntervalSec.toFixed(1)}s</span>
                          </div>
                          <input
                            type="range"
                            min={1.5}
                            max={6}
                            step={0.5}
                            value={duet.turnIntervalSec}
                            onChange={(e) =>
                              setDuet((prev) => ({ ...prev, turnIntervalSec: Number(e.target.value) }))
                            }
                            className="mt-1 h-1.5 w-full cursor-pointer accent-[#FF4D3D]"
                          />
                        </div>
                      )}

                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                            Partner Reaction
                          </label>
                          <select
                            value={duet.partnerReaction}
                            onChange={(e) =>
                              setDuet((prev) => ({
                                ...prev,
                                partnerReaction: e.target.value as ReactionType,
                              }))
                            }
                            className="mt-1 min-h-[34px] w-full rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-800 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100"
                          >
                            {REACTION_PRESETS.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                            Partner Action
                          </label>
                          <select
                            value={duet.partnerAction}
                            onChange={(e) =>
                              setDuet((prev) => ({
                                ...prev,
                                partnerAction: e.target.value as ActionType,
                              }))
                            }
                            className="mt-1 min-h-[34px] w-full rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-800 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100"
                          >
                            {ACTION_PRESETS.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                            Partner Prop
                          </label>
                          <select
                            value={duet.partnerProp}
                            onChange={(e) =>
                              setDuet((prev) => ({
                                ...prev,
                                partnerProp: e.target.value as PropType,
                              }))
                            }
                            className="mt-1 min-h-[34px] w-full rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-800 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100"
                          >
                            {PROP_PRESETS.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Clapperboard className="h-4 w-4 text-[#FF4D3D]" />
                      <p className="text-sm font-bold text-slate-900 dark:text-white">
                        Scene Director · टाइमलाइन डायरेक्टर
                      </p>
                    </div>
                    {timelineCues.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setTimelineCues([])}
                        className="text-xs font-semibold text-red-600 hover:underline"
                      >
                        Clear All
                      </button>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Schedule actions (walk, sit, rise, dance), reactions &amp; camera zooms at exact moments — plays automatically in preview &amp; exported video!
                  </p>
                </div>

                {/* Add Cue at Current Playhead */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800/80 dark:bg-[#0E1528]">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    <span>
                      Current Pose: <strong className="text-slate-900 dark:text-white">{getActionPreset(action).label}</strong> ·{' '}
                      <strong className="text-slate-900 dark:text-white">{getReactionPreset(reaction).label}</strong> ·{' '}
                      <strong className="text-slate-900 dark:text-white">{cameraShot}</strong>
                    </span>
                    <span className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                      @ {playbackTime.toFixed(1)}s
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddTimelineCue}
                    className="mt-2.5 inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
                  >
                    <Plus className="h-4 w-4" />
                    Add Director Cue at {playbackTime.toFixed(1)}s
                  </button>
                </div>

                {/* 1-Tap Auto-Director Story Presets */}
                <div>
                  <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    1-Tap Auto-Director Presets · ऑटो कहानी मोड
                  </p>
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <button
                      type="button"
                      onClick={() => handleApplyDirectorPreset('walk-sit-talk')}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left transition-colors hover:border-slate-900 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:hover:border-[#8B5CF6] dark:hover:bg-[#18223D]"
                    >
                      <div className="text-xs font-bold text-slate-900 dark:text-white">Walk → Sit → Rise</div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">चलकर बैठना और उठना</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyDirectorPreset('comedy-zoom')}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left transition-colors hover:border-slate-900 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:hover:border-[#8B5CF6] dark:hover:bg-[#18223D]"
                    >
                      <div className="text-xs font-bold text-slate-900 dark:text-white">Comedy Zoom</div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">शॉक्ड ज़ूम + हंसी + डांस</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyDirectorPreset('dance-finale')}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left transition-colors hover:border-slate-900 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:hover:border-[#8B5CF6] dark:hover:bg-[#18223D]"
                    >
                      <div className="text-xs font-bold text-slate-900 dark:text-white">Dance Party</div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">हाय → वॉक → मस्ती डांस</div>
                    </button>
                  </div>
                </div>

                {/* Cue List */}
                {timelineCues.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
                    No timeline cues yet. Pick a 1-tap preset above or scrub your audio and tap <strong>Add Director Cue</strong>.
                  </div>
                ) : (
                  <div className="max-h-60 space-y-2 overflow-y-auto">
                    {timelineCues.map((cue) => (
                      <div
                        key={cue.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800/80 dark:bg-[#131B31]"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            handleSeek(cue.timeSec);
                            setAction(cue.action);
                            onSelectReaction(cue.reaction);
                            setCameraShot(cue.cameraShot);
                          }}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        >
                          <span className="font-mono-tabular shrink-0 rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-white dark:bg-[#7C3AED]">
                            {cue.timeSec.toFixed(1)}s
                          </span>
                          <span className="truncate font-semibold text-slate-800 dark:text-slate-100">
                            {getActionPreset(cue.action).label} · {getReactionPreset(cue.reaction).label} · {cue.cameraShot}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setTimelineCues((prev) => prev.filter((item) => item.id !== cue.id))
                          }
                          aria-label="Remove director cue"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/15 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* STEP 3C: STYLE -> SCENE (Backgrounds & Presets) */}
            {studioStep === 'style' && styleSubTab === 'scene' && (
              <div className="space-y-4">
                {/* Custom User Background Upload Card */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800/80 dark:bg-[#0E1528]">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        Custom Background Photo · अपना बैकग्राउंड लगाएं
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        Upload any photo (room, village, stage, street) — baked directly into your 3D video!
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <label className="inline-flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white transition-colors hover:bg-slate-800 whitespace-nowrap dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]">
                      <Upload className="h-3.5 w-3.5" />
                      {customBackground ? 'Change Photo' : 'Upload Background Image'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={handleUploadCustomBackground}
                        className="hidden"
                      />
                    </label>
                    {customBackground && (
                      <button
                        type="button"
                        onClick={handleClearCustomBackground}
                        className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-500/30 dark:bg-[#131B31] dark:hover:bg-red-500/15"
                      >
                        <X className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    )}
                  </div>

                  {customBgError && (
                    <p className="mt-2 text-xs font-medium text-red-600">{customBgError}</p>
                  )}

                  {customBackground && (
                    <div className="mt-3 space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800/80">
                      <div className="flex items-center gap-3">
                        <img
                          src={customBackground.url}
                          alt="Custom stage background"
                          className="h-12 w-16 rounded-lg border border-slate-200 object-cover dark:border-slate-800/80"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                            {customBackground.name}
                          </p>
                          <div className="mt-1 flex gap-1.5">
                            {(['cover', 'contain'] as const).map((mode) => (
                              <button
                                key={mode}
                                type="button"
                                onClick={() =>
                                  setCustomBackground((prev) => (prev ? { ...prev, fit: mode } : prev))
                                }
                                className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                  customBackground.fit === mode
                                    ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                                    : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-300'
                                }`}
                              >
                                {mode === 'cover' ? 'Fill Screen' : 'Fit Full Photo'}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <div className="flex justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            <span>Depth Blur</span>
                            <span>{customBackground.blurPx}px</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={12}
                            step={1}
                            value={customBackground.blurPx}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setCustomBackground((prev) => (prev ? { ...prev, blurPx: val } : prev));
                            }}
                            className="mt-1 h-1.5 w-full cursor-pointer accent-slate-900"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            <span>Studio Dim</span>
                            <span>{Math.round(customBackground.dimOpacity * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={0.6}
                            step={0.05}
                            value={customBackground.dimOpacity}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setCustomBackground((prev) =>
                                prev ? { ...prev, dimOpacity: val } : prev
                              );
                            }}
                            className="mt-1 h-1.5 w-full cursor-pointer accent-slate-900"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Viral Video Frame & Broadcast Overlay (Breaking News Ticker / Shayari / Sad Status) */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800/80 dark:bg-[#0E1528]">
                  <div className="flex items-center gap-2">
                    <Newspaper className="h-4 w-4 text-[#FF4D3D]" />
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Viral Overlay · ब्रेकिंग न्यूज़ / शायरी बैनर
                    </p>
                  </div>
                  <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'none', label: 'None · सादा' },
                        { id: 'breaking-news', label: 'Breaking News LIVE' },
                        { id: 'shayari-card', label: 'Shayari / Swag' },
                        { id: 'sad-status', label: 'Sad Status' },
                      ] as Array<{ id: OverlayMode; label: string }>
                    ).map((ov) => (
                      <button
                        key={ov.id}
                        type="button"
                        onClick={() => setViralOverlay((prev) => ({ ...prev, mode: ov.id }))}
                        className={`min-h-[36px] rounded-lg border px-2 text-xs font-semibold transition-colors ${
                          viralOverlay.mode === ov.id
                            ? 'border-slate-900 bg-slate-900 text-white dark:bg-[#7C3AED]'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#1E293B]'
                        }`}
                      >
                        {ov.label}
                      </button>
                    ))}
                  </div>
                  {viralOverlay.mode !== 'none' && (
                    <input
                      type="text"
                      value={viralOverlay.headline}
                      onChange={(e) =>
                        setViralOverlay((prev) => ({
                          ...prev,
                          headline: e.target.value.slice(0, 120),
                        }))
                      }
                      placeholder="Type breaking news or headline..."
                      className="mt-2.5 min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800/80 dark:bg-[#131B31] dark:text-white dark:focus:border-[#8B5CF6]"
                    />
                  )}
                </div>

                {/* Hook Intro Card (First 1–2s Opening Banner on Preview & Export) */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800/80 dark:bg-[#0E1528]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Film className="h-4 w-4 text-[#FF4D3D]" />
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        Hook Intro Card · शुरुआती कार्ड
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={introCard.enabled}
                      onClick={() =>
                        setIntroCard((prev) => ({ ...prev, enabled: !prev.enabled }))
                      }
                      className={`inline-flex min-h-[28px] items-center rounded-md px-2.5 text-[10px] font-bold transition-colors ${
                        introCard.enabled
                          ? 'bg-[#FF4D3D] text-white'
                          : 'border border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#131B31] dark:text-slate-300'
                      }`}
                    >
                      {introCard.enabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  {introCard.enabled && (
                    <div className="mt-2.5 space-y-2">
                      <input
                        type="text"
                        value={introCard.title}
                        onChange={(e) =>
                          setIntroCard((prev) => ({
                            ...prev,
                            title: e.target.value.slice(0, 60),
                          }))
                        }
                        placeholder="Hook headline (e.g. रुको! ये देखो)"
                        className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800/80 dark:bg-[#131B31] dark:text-white"
                      />
                      <input
                        type="text"
                        value={introCard.subtitle ?? ''}
                        onChange={(e) =>
                          setIntroCard((prev) => ({
                            ...prev,
                            subtitle: e.target.value.slice(0, 60),
                          }))
                        }
                        placeholder="Subtitle (optional, e.g. Subscribe for more)"
                        className="min-h-[36px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-slate-900 focus:outline-none dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200"
                      />
                      <div className="grid grid-cols-3 gap-1.5">
                        {[1.2, 1.6, 2.2].map((dur) => (
                          <button
                            key={dur}
                            type="button"
                            onClick={() =>
                              setIntroCard((prev) => ({ ...prev, durationSec: dur }))
                            }
                            className={`min-h-[32px] rounded-lg text-[11px] font-bold transition-colors ${
                              Math.abs(introCard.durationSec - dur) < 0.05
                                ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#131B31] dark:text-slate-200'
                            }`}
                          >
                            {dur}s
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Lighting Mood Presets & Procedural Scene Ambience Audio */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800/80 dark:bg-[#0E1528]">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                      <Sun className="h-3.5 w-3.5 text-amber-500" />
                      Lighting Mood · रोशनी
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={sceneAmbienceEnabled}
                      onClick={() => setSceneAmbienceEnabled((v) => !v)}
                      className={`inline-flex min-h-[28px] items-center gap-1 rounded-md px-2 text-[10px] font-bold transition-colors ${
                        sceneAmbienceEnabled
                          ? 'bg-emerald-600 text-white'
                          : 'border border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#131B31] dark:text-slate-300'
                      }`}
                    >
                      {sceneAmbienceEnabled ? <Volume2 className="h-3 w-3" /> : <VolumeX className="h-3 w-3" />}
                      Ambience {sceneAmbienceEnabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                    {LIGHTING_MOOD_PRESETS.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setLightingMood(m.id)}
                        className={`min-h-[36px] rounded-lg px-2 py-1 text-[11px] font-bold transition-colors ${
                          lightingMood === m.id
                            ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  {hasSceneAmbience(backgroundId) && (
                    <p className="mt-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                      Background sound: {getSceneAmbienceLabel(backgroundId)} (auto-mixed during Play &amp; Export)
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      20 Scenic 3D Environments · कॉफ़ी शॉप, पॉडकास्ट, ट्रेन, ढाबा व गाँव
                    </p>
                    {!hasActiveSubscription && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200">
                        Subscription
                      </span>
                    )}
                  </div>
                  {FURNITURE_SEATING_SCENE_IDS.has(backgroundId) && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100">
                      <span className="font-semibold">3D Furniture Active!</span>
                      <button
                        type="button"
                        onClick={() => {
                          setAction('sit');
                          setCameraShot('fullbody');
                        }}
                        className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white dark:bg-[#7C3AED]"
                      >
                        Sit on Furniture
                      </button>
                      {(backgroundId === 'village-charpai' || backgroundId === 'bedroom-palang') && (
                        <button
                          type="button"
                          onClick={() => {
                            if (!hasActiveSubscription) {
                              onOpenPlans?.();
                              return;
                            }
                            setAction('lie-relax');
                            setCameraShot('fullbody');
                          }}
                          className="rounded-lg bg-[#FF4D3D] px-2.5 py-1 text-[11px] font-bold text-white"
                        >
                          Lie / Relax · लेटें
                        </button>
                      )}
                    </div>
                  )}
                  <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {BACKGROUND_PRESETS.filter((bg) => SCENIC_ENVIRONMENT_IDS.has(bg.id)).map((bg) => {
                      const active = !customBackground && bg.id === backgroundId;
                      const locked = bg.planTier === 'premium' && !hasActiveSubscription;
                      return (
                        <button
                          key={bg.id}
                          type="button"
                          onClick={() => {
                            if (locked) {
                              setSubscriptionNotice(
                                `${bg.name} (3D Scene) unlocks with a TALK3D Subscription.`
                              );
                              onOpenPlans?.();
                              return;
                            }
                            handleClearCustomBackground();
                            setBackgroundId(bg.id);
                            if (bg.id === 'village-charpai' || bg.id === 'bedroom-palang' || bg.id === 'village-chabutra') {
                              if (cameraShot === 'closeup') setCameraShot('fullbody');
                            }
                          }}
                          className={`relative overflow-hidden rounded-xl border text-left transition-all ${
                            active
                              ? 'border-slate-900 ring-2 ring-slate-900/15'
                              : locked
                                ? 'border-amber-200 hover:border-amber-300 dark:border-amber-500/30'
                                : 'border-slate-200 hover:border-slate-300 dark:border-slate-800/80 dark:hover:border-slate-600'
                          }`}
                        >
                          <div className="relative h-14 w-full" style={{ background: bg.previewCss }}>
                            {locked && (
                              <span className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-md bg-slate-950/70 text-amber-300">
                                <Lock className="h-3 w-3" />
                              </span>
                            )}
                          </div>
                          <div className="bg-white px-2.5 py-2 text-xs font-semibold text-slate-800 truncate dark:bg-[#131B31] dark:text-slate-100">
                            {bg.name}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <p className="mt-4 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Studio &amp; Stage Backdrops
                  </p>
                  <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {BACKGROUND_PRESETS.filter(
                      (bg) => !SCENIC_ENVIRONMENT_IDS.has(bg.id)
                    ).map((bg) => {
                      const active = !customBackground && bg.id === backgroundId;
                      return (
                        <button
                          key={bg.id}
                          type="button"
                          onClick={() => {
                            handleClearCustomBackground();
                            setBackgroundId(bg.id);
                          }}
                          className={`overflow-hidden rounded-xl border text-left transition-all ${
                            active
                              ? 'border-slate-900 ring-2 ring-slate-900/15'
                              : 'border-slate-200 hover:border-slate-300 dark:border-slate-800/80 dark:hover:border-slate-600'
                          }`}
                        >
                          <div
                            className="h-14 w-full"
                            style={
                              bg.type === 'transparent'
                                ? {
                                    backgroundImage: bg.previewCss,
                                    backgroundSize: '14px 14px',
                                    backgroundPosition: '0 0, 0 7px, 7px -7px, -7px 0',
                                    backgroundColor: '#F8FAFC',
                                  }
                                : { background: bg.previewCss }
                            }
                          />
                          <div className="bg-white px-2.5 py-2 text-xs font-semibold text-slate-800 truncate dark:bg-[#131B31] dark:text-slate-100">
                            {bg.name}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* #6 Cloud Save & "My Scene Presets" */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800/80 dark:bg-[#0E1528]">
                  <div className="flex items-center gap-2">
                    <Bookmark className="h-4 w-4 text-[#FF4D3D]" />
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        My Scene Presets · सीन सेव करें
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Save character, outfit, background, VFX &amp; camera to reuse in 1 tap.
                      </p>
                    </div>
                  </div>

                  <div className="mt-2.5 flex gap-2">
                    <input
                      type="text"
                      value={presetNameInput}
                      onChange={(e) => setPresetNameInput(e.target.value.slice(0, 80))}
                      placeholder="Preset name (e.g. Comedy Show Setup)..."
                      className="min-h-[40px] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800/80 dark:bg-[#131B31] dark:text-white dark:focus:border-[#8B5CF6]"
                    />
                    <button
                      type="button"
                      disabled={savingPreset}
                      onClick={() => void handleSaveCurrentPreset()}
                      className="min-h-[40px] shrink-0 rounded-xl bg-slate-900 px-3.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
                    >
                      {savingPreset ? 'Saving...' : 'Save Preset'}
                    </button>
                  </div>

                  {presetNotice && (
                    <p className="mt-2 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">{presetNotice}</p>
                  )}

                  {scenePresets.length > 0 && (
                    <div className="mt-3 max-h-48 space-y-2 overflow-y-auto border-t border-slate-200 pt-2.5 dark:border-slate-800/80">
                      {scenePresets.map((preset) => (
                        <div
                          key={preset.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-800/80 dark:bg-[#131B31]"
                        >
                          <button
                            type="button"
                            onClick={() => applyScenePresetRecord(preset)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                              {preset.name}
                            </p>
                            <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                              {getCharacterById(preset.characterId).name} · {preset.action} ·{' '}
                              {getBackgroundById(preset.backgroundId).name}
                            </p>
                          </button>
                          {onDeleteScenePreset && (
                            <button
                              type="button"
                              onClick={() => onDeleteScenePreset(preset.id)}
                              aria-label="Delete scene preset"
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/15 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* STEP 4B: EXPORT -> CAPTIONS */}
            {studioStep === 'export' && exportSubTab === 'captions' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">Subtitles</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Burned directly into your exported video
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={subtitleSettings.enabled}
                    onClick={() =>
                      setSubtitleSettings((s) => ({ ...s, enabled: !s.enabled }))
                    }
                    className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors ${
                      subtitleSettings.enabled ? 'bg-[#FF4D3D]' : 'bg-slate-200 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform dark:bg-[#131B31] ${
                        subtitleSettings.enabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {/* Language + Auto-Transcribe */}
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'auto', label: 'Auto' },
                      { id: 'en', label: 'English' },
                      { id: 'hi', label: 'हिन्दी / Hindi' },
                    ] as Array<{ id: SubtitleLanguage; label: string }>
                  ).map((lang) => (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() =>
                        setSubtitleSettings((s) => ({ ...s, language: lang.id }))
                      }
                      className={`min-h-[40px] rounded-lg border px-2 text-xs font-semibold transition-colors ${
                        subtitleSettings.language === lang.id
                          ? 'border-slate-900 bg-slate-900 text-white dark:bg-[#7C3AED]'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]'
                      }`}
                    >
                      {lang.label}
                    </button>
                  ))}
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={!audioBlob || transcribing}
                    onClick={handleAutoTranscribe}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
                  >
                    {transcribing ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Transcribing...
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4" />
                        Auto-Generate from Voice
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={!audioBlob}
                    onClick={handleAddSubtitleLine}
                    className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#18223D]"
                  >
                    + Add Line
                  </button>
                </div>

                {transcribeError && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                    {transcribeError}
                  </div>
                )}

                {/* Reels Viral Caption Style Switcher (Bouncing Karaoke / Bold Reel / Classic) */}
                <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Viral Caption Style · सबटाइटल स्टाइल
                  </label>
                  <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'karaoke', label: 'Karaoke Pop' },
                        { id: 'bold-reel', label: 'Bold Reel' },
                        { id: 'classic', label: 'Classic Box' },
                      ] as Array<{ id: SubtitleStyle; label: string }>
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setSubtitleSettings((s) => ({ ...s, style: st.id }))}
                        className={`min-h-[36px] rounded-lg border px-2 text-[11px] font-bold transition-colors ${
                          (subtitleSettings.style ?? 'karaoke') === st.id
                            ? 'border-[#FF4D3D] bg-[#FF4D3D] text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Style Customization: Position, Size, Text Color */}
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Position
                    </label>
                    <div className="mt-1.5 grid grid-cols-3 gap-1">
                      {(['top', 'center', 'bottom'] as const).map((pos) => (
                        <button
                          key={pos}
                          type="button"
                          onClick={() =>
                            setSubtitleSettings((s) => ({ ...s, position: pos }))
                          }
                          className={`min-h-[36px] rounded-lg border text-[11px] font-semibold capitalize ${
                            subtitleSettings.position === pos
                              ? 'border-slate-900 bg-slate-900 text-white dark:bg-[#7C3AED]'
                              : 'border-slate-200 text-slate-700 dark:border-slate-800/80 dark:text-slate-200'
                          }`}
                        >
                          {pos}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Font Size
                    </label>
                    <div className="mt-1.5 grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'sm', label: 'S' },
                          { id: 'md', label: 'M' },
                          { id: 'lg', label: 'L' },
                        ] as const
                      ).map((sz) => (
                        <button
                          key={sz.id}
                          type="button"
                          onClick={() =>
                            setSubtitleSettings((s) => ({ ...s, fontSize: sz.id }))
                          }
                          className={`min-h-[36px] rounded-lg border text-[11px] font-semibold ${
                            subtitleSettings.fontSize === sz.id
                              ? 'border-slate-900 bg-slate-900 text-white dark:bg-[#7C3AED]'
                              : 'border-slate-200 text-slate-700 dark:border-slate-800/80 dark:text-slate-200'
                          }`}
                        >
                          {sz.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Subtitle Color
                  </label>
                  <div className="mt-1.5 flex items-center gap-2">
                    {['#FFFFFF', '#FDE047', '#38BDF8', '#FB7185', '#4ADE80'].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setSubtitleSettings((s) => ({ ...s, color: hex }))}
                        aria-label={`Subtitle color ${hex}`}
                        className={`h-8 w-8 rounded-full border-2 ${
                          subtitleSettings.color === hex
                            ? 'border-slate-900 scale-110'
                            : 'border-slate-200 dark:border-slate-800/80'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    <input
                      type="color"
                      value={subtitleSettings.color}
                      onChange={(e) =>
                        setSubtitleSettings((s) => ({ ...s, color: e.target.value }))
                      }
                      aria-label="Custom subtitle color"
                      className="h-8 w-10 cursor-pointer rounded border border-slate-200 dark:border-slate-800/80"
                    />
                  </div>
                </div>

                {/* Editable Subtitle Segments */}
                {subtitles.length > 0 && (
                  <div className="max-h-52 space-y-2 overflow-y-auto border-t border-slate-100 pt-3 dark:border-slate-800">
                    {subtitles.map((seg, idx) => (
                      <div
                        key={seg.id}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800/80 dark:bg-[#0E1528]"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-mono-tabular">
                            {seg.startSec.toFixed(1)}s – {seg.endSec.toFixed(1)}s
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setSubtitles((prev) => prev.filter((item) => item.id !== seg.id))
                            }
                            className="text-red-600 hover:underline"
                          >
                            Remove
                          </button>
                        </div>
                        <input
                          type="text"
                          value={seg.text}
                          placeholder={`Subtitle line ${idx + 1}...`}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSubtitles((prev) =>
                              prev.map((item) =>
                                item.id === seg.id ? { ...item, text: val } : item
                              )
                            );
                          }}
                          className="mt-1.5 min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800/80 dark:bg-[#131B31] dark:text-white dark:focus:border-[#8B5CF6]"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* STEP 2C: VOICE -> VOICE FX, MUSIC & GLB TOOLS */}
            {studioStep === 'voice' && voiceSubTab === 'fx' && (
              <div id="studio-audio-section" className="scroll-mt-20 space-y-5">
                {/* Voice Changer FX (Cartoon / Cute Kid / Chipmunk / Deep Bass) */}
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Wand2 className="h-4 w-4 text-[#FF4D3D]" />
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        Voice Changer FX · आवाज़ बदलें
                      </p>
                    </div>
                    {isApplyingVoiceFx && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#FF4D3D]">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        Re-syncing...
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Transform your voice for animals or cartoon comedy — lip-sync stays 100% locked!
                  </p>
                  <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {VOICE_EFFECT_PRESETS.map((vfx) => (
                      <button
                        key={vfx.id}
                        type="button"
                        disabled={isApplyingVoiceFx}
                        onClick={() => void handleSelectVoiceEffect(vfx.id)}
                        className={`min-h-[42px] rounded-xl border px-2.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                          voiceEffect === vfx.id
                            ? 'border-[#FF4D3D] bg-[#FF4D3D] text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]'
                        }`}
                      >
                        {vfx.label} · {vfx.hindiLabel}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Viral Meme Sound FX Board (Live Preview + Stamped into Exported Video!) */}
                <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Zap className="h-4 w-4 text-amber-500" />
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        Viral Meme SFX Board · कॉमेडी साउंड्स
                      </p>
                    </div>
                    {sfxEvents.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSfxEvents([])}
                        className="text-[11px] font-semibold text-red-600 hover:underline"
                      >
                        Clear ({sfxEvents.length})
                      </button>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Tap any sound to preview &amp; drop it at <strong className="font-mono-tabular text-slate-800 dark:text-slate-100">{playbackTime.toFixed(1)}s</strong> (baked into video export!).
                  </p>
                  <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {MEME_SFX_PRESETS.map((sfx) => (
                      <button
                        key={sfx.id}
                        type="button"
                        onClick={() => handleTriggerMemeSfx(sfx.id, Boolean(audioBuffer))}
                        className="min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-800 transition-colors hover:border-amber-400 hover:bg-amber-50 active:scale-[0.98] dark:border-slate-800/80 dark:bg-[#0E1528] dark:text-slate-100"
                      >
                        {sfx.label} · {sfx.hindiLabel}
                      </button>
                    ))}
                  </div>
                  {sfxEvents.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {sfxEvents.map((ev) => (
                        <span
                          key={ev.id}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100"
                        >
                          <span className="font-mono-tabular">{ev.timeSec.toFixed(1)}s</span>
                          <span>{getMemeSfxPreset(ev.sfx).label}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setSfxEvents((prev) => prev.filter((item) => item.id !== ev.id))
                            }
                            aria-label="Remove sound effect"
                            className="text-amber-700 hover:text-red-600 dark:text-amber-300 dark:hover:text-red-400"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <Music className="h-4 w-4 text-slate-700 dark:text-slate-200" />
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Background Music (Off by Default)
                    </p>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Mixed softly underneath your original recorded voice.
                  </p>
                  <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {(
                      [
                        { id: 'none', label: 'None (Voice Only)' },
                        { id: 'comedy', label: 'Comedy Pop' },
                        { id: 'sad', label: 'Soft Piano' },
                        { id: 'romantic', label: 'Romantic' },
                        { id: 'dramatic', label: 'Dramatic' },
                      ] as Array<{ id: MusicMood; label: string }>
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setMusicMood(m.id)}
                        className={`min-h-[42px] rounded-xl border px-3 text-xs font-semibold transition-colors ${
                          musicMood === m.id
                            ? 'border-slate-900 bg-slate-900 text-white dark:bg-[#7C3AED]'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 3D Mobile Performance Mode */}
                <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">3D Graphics Quality</p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Choose Low Power on older phones to reduce battery &amp; memory usage.
                  </p>
                  <div className="mt-2.5 grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'auto', label: 'Auto' },
                        { id: 'high', label: 'High' },
                        { id: 'low', label: 'Low Power' },
                      ] as Array<{ id: RenderQualityMode; label: string }>
                    ).map((q) => (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => setRenderQuality(q.id)}
                        className={`min-h-[40px] rounded-xl border text-xs font-semibold ${
                          renderQuality === q.id
                            ? 'border-slate-900 bg-slate-900 text-white dark:bg-[#7C3AED]'
                            : 'border-slate-200 bg-white text-slate-700 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200'
                        }`}
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* GLB Model Integration & Export */}
                <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <Box className="h-4 w-4 text-slate-700 dark:text-slate-200" />
                    <p className="text-xs font-bold text-slate-900 dark:text-white">GLB / GLTF 3D Asset Tools</p>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Export this character as a standard .glb model or load your own rigged GLB
                    avatar with ARKit / Oculus viseme blendshapes.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleExportGlb}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#18223D]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download {character.name}.glb
                    </button>
                    <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#18223D]">
                      <Upload className="h-3.5 w-3.5" />
                      Load Custom .GLB
                      <input
                        type="file"
                        accept=".glb,.gltf"
                        onChange={handleCustomGlbUpload}
                        className="hidden"
                      />
                    </label>
                    {customGlbUrl && (
                      <button
                        type="button"
                        onClick={() => setCustomGlbUrl(undefined)}
                        className="min-h-[42px] rounded-xl px-3 text-xs font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-500/15"
                      >
                        Revert to {character.name}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Visual 20-Model Picker Modal (Choose Model 1 OR Model 2 for Duet!) */}
      {modelPickerSlot && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={modelPickerSlot === 'partner' ? 'Choose 2nd Model for Duet' : 'Choose 1st Model'}
          onClick={() => setModelPickerSlot(null)}
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl dark:bg-[#131B31]"
          >
            {/* Modal Header */}
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800/80">
              <div className="min-w-0">
                <span
                  className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white ${
                    modelPickerSlot === 'partner' ? 'bg-[#FF4D3D]' : 'bg-slate-900'
                  }`}
                >
                  {modelPickerSlot === 'partner' ? 'Model 2 · Right Side (Duet)' : 'Model 1 · Left Side'}
                </span>
                <h2 className="mt-1 truncate text-base font-extrabold text-slate-900 sm:text-lg dark:text-white">
                  {modelPickerSlot === 'partner'
                    ? 'Choose 2nd Model'
                    : 'Choose 1st Model'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {modelPickerSlot === 'partner'
                    ? `Paired with ${character.name} — pick any human or animal`
                    : `Select from ${allAvailableCharacters.length} animated 3D humans and animals.`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModelPickerSlot(null)}
                aria-label="Close model picker"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-300 dark:hover:bg-[#1E293B] dark:hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Search & Species Filter Bar */}
            <div className="flex shrink-0 flex-col gap-2.5 border-b border-slate-100 bg-slate-50 px-5 py-3 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-[#0E1528]">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Search मुर्गा, मुर्गी, बकरी, तोता, बिल्ली, गाय, शेर, इंसान..."
                  className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white pr-3 pl-9 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none dark:border-slate-800/80 dark:bg-[#131B31] dark:text-white dark:placeholder:text-slate-500 dark:focus:border-[#8B5CF6]"
                />
              </div>
              <div className="flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800/80 dark:bg-[#131B31]">
                {(
                  [
                    { id: 'all', label: `All (${allAvailableCharacters.length})` },
                    {
                      id: 'animal',
                      label: `Animals (${allAvailableCharacters.filter((c) => (c.speciesGroup ?? 'human') === 'animal').length})`,
                    },
                    {
                      id: 'human',
                      label: `Humans (${allAvailableCharacters.filter((c) => (c.speciesGroup ?? 'human') === 'human').length})`,
                    },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setPickerSpecies(f.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                      pickerSpecies === f.id
                        ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#1E293B] dark:hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Dedicated flex-1 scroll wrapper prevents mobile Chrome grid-row collapse */}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">
              <div className="grid auto-rows-max grid-cols-4 gap-3 sm:grid-cols-5 md:grid-cols-6">
                {/* Quick Photo -> 3D Rig Squircle Tile */}
                <button
                  type="button"
                  onClick={() => {
                    const slot = modelPickerSlot;
                    setModelPickerSlot(null);
                    setImageTo3dSlot(slot);
                  }}
                  className="group flex min-w-0 flex-col items-center text-center focus:outline-none"
                >
                  <div className="flex aspect-square w-full flex-col items-center justify-center rounded-[22px] border-2 border-dashed border-[#FF4D3D]/60 bg-[#FF4D3D]/5 text-[#FF4D3D] transition hover:bg-[#FF4D3D]/10">
                    <Wand2 className="h-6 w-6" />
                  </div>
                  <span className="mt-1.5 w-full truncate text-[11px] font-bold text-[#FF4D3D]">
                    Photo→3D
                  </span>
                </button>

                {allAvailableCharacters.filter((c) => {
                  const matchesSpecies =
                    pickerSpecies === 'all' || (c.speciesGroup ?? 'human') === pickerSpecies;
                  const q = pickerSearch.trim().toLowerCase();
                  const matchesQuery =
                    !q ||
                    c.name.toLowerCase().includes(q) ||
                    c.emotionLabel.toLowerCase().includes(q) ||
                    c.tagline.toLowerCase().includes(q) ||
                    (c.searchKeywords ?? []).some((kw) => kw.toLowerCase().includes(q));
                  return matchesSpecies && matchesQuery;
                }).map((c) => {
                  const snap = getCachedCharacterSnapshot(c.id) || c.customRig?.cutoutImageDataUrl || null;
                  const isModel1 = c.id === character.id;
                  const isModel2 = duet.enabled && c.id === duet.partnerCharacterId;
                  const isSelectedForThisSlot =
                    modelPickerSlot === 'partner' ? isModel2 : isModel1;

                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => handleSelectModelFromPicker(c)}
                      className="group flex min-w-0 flex-col items-center text-center focus:outline-none"
                    >
                      <div
                        className={`relative aspect-square w-full overflow-hidden rounded-[22px] transition-all duration-150 ${
                          isSelectedForThisSlot
                            ? modelPickerSlot === 'partner'
                              ? 'ring-2 ring-[#FF4D3D] ring-offset-2 ring-offset-white dark:ring-offset-[#131B31]'
                              : 'ring-2 ring-emerald-500 ring-offset-2 ring-offset-white dark:ring-offset-[#131B31]'
                            : 'ring-1 ring-black/5 group-hover:scale-[1.04] group-hover:shadow-md dark:ring-white/10'
                        }`}
                        style={{ background: c.stageBackdrop }}
                      >
                        {snap ? (
                          <img
                            src={snap}
                            alt={c.name}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover object-top transition-transform duration-200 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-lg font-extrabold text-white">
                            {c.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        {isSelectedForThisSlot ? (
                          <span className="absolute top-1.5 right-1.5 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#131B31]" />
                        ) : isModel1 ? (
                          <span className="absolute top-1.5 left-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-slate-900/90 text-[9px] font-bold text-white">
                            1
                          </span>
                        ) : isModel2 ? (
                          <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#FF4D3D] text-[9px] font-bold text-white">
                            2
                          </span>
                        ) : null}
                      </div>
                      <span
                        className={`mt-1.5 w-full truncate text-[11px] font-semibold sm:text-xs ${
                          isSelectedForThisSlot
                            ? 'font-bold text-slate-900 dark:text-white'
                            : 'text-slate-600 group-hover:text-slate-900 dark:text-slate-300 dark:group-hover:text-white'
                        }`}
                      >
                        {c.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Interactive Image-to-3D Rigging Converter Modal right inside Studio */}
      {imageTo3dSlot && (
        <ImageTo3DWorkspace
          isModal
          customModels={customModels}
          wallet={wallet}
          onWalletUpdated={onWalletUpdated}
          onOpenPlans={onOpenPlans}
          targetSlotLabel={
            imageTo3dSlot === 'partner' ? 'Model 2 · Right (Duet)' : 'Model 1 · Left'
          }
          onSaveModel={async (m) => {
            await onSaveCustomModel?.(m);
          }}
          onUseModelInStudio={(charConfig) => {
            if (imageTo3dSlot === 'partner') {
              setDuet((prev) => ({
                ...prev,
                enabled: true,
                partnerCharacterId: charConfig.id,
                partnerReaction: charConfig.defaultReaction ?? prev.partnerReaction,
              }));
              setEditingSlot('partner');
            } else {
              setCustomGlbUrl(undefined);
              onSelectCharacter(charConfig);
              setEditingSlot('primary');
            }
            setImageTo3dSlot(null);
          }}
          onDeleteModel={onDeleteCustomModel}
          onClose={() => setImageTo3dSlot(null)}
        />
      )}

      {/* Automatic Post-Generation Feedback Modal */}
      <PostExportFeedbackModal
        open={showPostExportFeedback}
        context={exportFeedbackContext}
        defaultAuthorName={userDisplayName}
        onClose={() => setShowPostExportFeedback(false)}
        onSubmitFeedback={onSubmitFeedback}
        onOpenFeedbackPage={onOpenFeedbackPage}
      />
    </div>
  );
};
