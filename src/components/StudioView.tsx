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
} from 'lucide-react';
import {
  APP_CONFIG,
  BACKGROUND_PRESETS,
  CHARACTERS,
  getBackgroundById,
  getBaseEmotionForReaction,
  getReactionPreset,
  REACTION_PRESETS,
} from '../config/appConfig';
import type {
  AspectRatio,
  CharacterConfig,
  ExportQuality,
  MusicMood,
  ProjectRecord,
  ReactionType,
  RenderQualityMode,
  SubtitleLanguage,
  SubtitleSegment,
  SubtitleSettings,
  VisemeFrame,
} from '../types/talk3d';
import { TalkingStage3D } from './TalkingStage3D';
import { VoiceRecorderSession } from '../engine/voiceRecorder';
import {
  analyzeAudioBufferToVisemeTimeline,
  decodeAudioBlob,
} from '../engine/lipSyncEngine';
import {
  exportTalkingAvatarVideo,
  VideoExportCancelledError,
  type VideoExportResult,
} from '../engine/videoExporter';
import { renderProceduralMusicTrack } from '../engine/backgroundMusic';
import { exportCharacterToGlb } from '../engine/gltfCharacterAdapter';
import {
  buildSegmentsFromLiveTranscript,
  transcribeRecordedAudio,
} from '../services/subtitleService';
import { loadMediaBlob, saveMediaBlob } from '../services/localMediaStore';

interface StudioViewProps {
  character: CharacterConfig;
  reaction: ReactionType;
  onSelectReaction: (reaction: ReactionType) => void;
  initialProjectToLoad?: ProjectRecord | null;
  onClearInitialProject?: () => void;
  initialUploadedAudio?: File | null;
  onClearInitialUploadedAudio?: () => void;
  onSelectCharacter: (char: CharacterConfig) => void;
  onProjectSaved: (project: ProjectRecord) => void;
  onVideoExported: (project: ProjectRecord) => void;
  onVideoDownloaded: (projectId: string) => void;
  userUid: string | null;
  maxRecordingSec: number;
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
  onSelectCharacter,
  onProjectSaved,
  onVideoExported,
  onVideoDownloaded,
  userUid,
  maxRecordingSec,
}) => {
  const [studioSpeciesFilter, setStudioSpeciesFilter] = useState<'all' | 'animal' | 'human'>('all');
  // Recording state
  const recorderRef = useRef<VoiceRecorderSession | null>(null);
  const [recState, setRecState] = useState<'idle' | 'recording' | 'paused' | 'ready'>('idle');
  const [recSeconds, setRecSeconds] = useState(0);
  const [liveMicLevel, setLiveMicLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const [isAnalyzingAudio, setIsAnalyzingAudio] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [isDraggingAudio, setIsDraggingAudio] = useState(false);
  const pendingAutoPlayRef = useRef(false);

  // Audio & lip-sync state
  const [projectId, setProjectId] = useState<string>(() => `clip-${Date.now()}`);
  const [projectTitle, setProjectTitle] = useState<string>(`${character.name} Reaction`);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioBuffer, setAudioBuffer] = useState<AudioBuffer | null>(null);
  const [durationSec, setDurationSec] = useState<number>(0);
  const [visemeTimeline, setVisemeTimeline] = useState<VisemeFrame[]>([]);

  // Synchronized Playback state
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const musicCtxRef = useRef<AudioContext | null>(null);
  const musicSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackTime, setPlaybackTime] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);

  // Customization state
  const [activeTab, setActiveTab] = useState<'export' | 'background' | 'subtitles' | 'audio'>('export');
  const [backgroundId, setBackgroundId] = useState<string>('cartoon-studio');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(APP_CONFIG.DEFAULT_ASPECT_RATIO);
  const [exportQuality, setExportQuality] = useState<ExportQuality>('720p');
  const [renderQuality, setRenderQuality] = useState<RenderQualityMode>('auto');
  const [musicMood, setMusicMood] = useState<MusicMood>('none');
  const [customGlbUrl, setCustomGlbUrl] = useState<string | undefined>(undefined);
  const activeRigRootRef = useRef<THREE.Group | null>(null);

  // Subtitles state
  const [subtitles, setSubtitles] = useState<SubtitleSegment[]>([]);
  const [subtitleSettings, setSubtitleSettings] = useState<SubtitleSettings>({
    enabled: false,
    language: 'auto',
    color: '#FFFFFF',
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    fontSize: 'md',
    position: 'bottom',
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

  // Keep refs of active object URLs so unmount cleanup never leaks blobs due to stale closures
  const audioUrlRef = useRef<string | null>(null);
  const exportedVideoUrlRef = useRef<string | null>(null);
  const customGlbUrlRef = useRef<string | undefined>(undefined);
  audioUrlRef.current = audioUrl;
  exportedVideoUrlRef.current = exportedVideoUrl;
  customGlbUrlRef.current = customGlbUrl;

  // Cleanup object URLs, recorder & in-flight video export on unmount
  useEffect(() => {
    return () => {
      exportAbortRef.current?.abort();
      recorderRef.current?.discard();
      stopMusicPreview();
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
      if (exportedVideoUrlRef.current) URL.revokeObjectURL(exportedVideoUrlRef.current);
      if (customGlbUrlRef.current) URL.revokeObjectURL(customGlbUrlRef.current);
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

  // Re-analyze viseme timeline whenever audioBuffer or subtitles change
  useEffect(() => {
    if (!audioBuffer) {
      setVisemeTimeline([]);
      return;
    }
    const timeline = analyzeAudioBufferToVisemeTimeline(audioBuffer, subtitles, 30);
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
    let raf = 0;
    const syncTime = () => {
      const audio = audioElRef.current;
      if (audio) {
        setPlaybackTime(audio.currentTime);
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
  }, [isPlaying]);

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

  const getPlaybackTimeSec = useCallback(() => {
    return audioElRef.current?.currentTime ?? 0;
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
      const exactDur = decoded.duration || fallbackDuration;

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
      const computedTimeline = analyzeAudioBufferToVisemeTimeline(decoded, initialSubtitles, 30);

      const nextUrl = URL.createObjectURL(blob);
      if (options?.autoPlayLipSync) {
        pendingAutoPlayRef.current = true;
      }
      setAudioUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setAudioBlob(blob);
      setAudioBuffer(decoded);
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

  // Start Microphone Recording
  const handleStartRecording = async () => {
    handleStopPlayback();
    setMicError(null);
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
    try {
      const result = await session.stop();
      recorderRef.current = null;
      setLiveMicLevel(0);
      await ingestAudioBlob(result.blob, result.durationSec, result.liveTranscript, true);
    } catch (err) {
      setMicError(err instanceof Error ? err.message : 'Could not decode recorded audio.');
      setRecState('idle');
    }
  };

  const handleDeleteRecording = () => {
    handleStopPlayback();
    recorderRef.current?.discard();
    recorderRef.current = null;
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    if (exportedVideoUrl) URL.revokeObjectURL(exportedVideoUrl);
    setAudioUrl(null);
    setAudioBlob(null);
    setAudioBuffer(null);
    setVisemeTimeline([]);
    setSubtitles([]);
    setDurationSec(0);
    setRecSeconds(0);
    setPlaybackTime(0);
    setExportedVideo(null);
    setExportedVideoUrl(null);
    setUploadedFileName(null);
    setRecState('idle');
    setMicError(null);
  };

  const processUploadedAudioFile = async (file: File) => {
    handleStopPlayback();
    recorderRef.current?.discard();
    recorderRef.current = null;
    try {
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

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
  };

  // Real Video Export Pipeline
  const handleGenerateVideo = async () => {
    if (!audioBuffer || visemeTimeline.length === 0 || isExporting) return;
    handleStopPlayback();
    exportAbortRef.current?.abort();
    const abortController = new AbortController();
    exportAbortRef.current = abortController;

    setIsExporting(true);
    setExportProgress(2);
    setExportStage('Initializing video encoder...');
    setExportError(null);
    setShareFeedback(null);

    try {
      // Give the live 3D stage one frame to pause so GPU memory stays dedicated to export
      await new Promise((r) => window.setTimeout(r, 60));

      const result = await exportTalkingAvatarVideo({
        character,
        reaction,
        customGlbUrl,
        background: selectedBackground,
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
      onVideoExported({
        id: projectId,
        ownerId: userUid || 'guest',
        title: projectTitle.trim() || `${character.name} Reaction`,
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
    } catch (err) {
      if (err instanceof VideoExportCancelledError || abortController.signal.aborted) {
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
    <div className="mx-auto w-full max-w-7xl px-4 pt-5 pb-24 sm:px-6 lg:px-8 lg:pb-12">
      {/* Hidden native audio element driving exact synced playback */}
      <audio
        ref={audioElRef}
        src={audioUrl ?? undefined}
        onEnded={() => {
          setIsPlaying(false);
          stopMusicPreview();
          setPlaybackTime(durationSec);
        }}
        preload="auto"
      />

      {/* Character Quick Switcher Bar with Animals / Humans Filter */}
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          <div className="flex shrink-0 items-center rounded-xl border border-slate-200 bg-white p-1">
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
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors whitespace-nowrap ${
                  studioSpeciesFilter === f.id
                    ? 'bg-[#FF4D3D] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          {CHARACTERS.filter(
            (c) => studioSpeciesFilter === 'all' || (c.speciesGroup ?? 'human') === studioSpeciesFilter
          ).map((c) => {
            const active = c.id === character.id && !customGlbUrl;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setCustomGlbUrl(undefined);
                  onSelectCharacter(c);
                }}
                className={`min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {c.name} · {c.emotionLabel}
              </button>
            );
          })}
        </div>

        <input
          type="text"
          value={projectTitle}
          onChange={(e) => setProjectTitle(e.target.value.slice(0, 120))}
          aria-label="Clip title"
          placeholder="Clip title..."
          className="min-h-[40px] w-full shrink-0 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-900 focus:border-slate-900 focus:outline-none sm:w-64"
        />
      </div>

      {/* Main Studio Split: 3D Stage (Left) + Voice, Playback & Export Controls (Right) */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left Column: Live 3D Stage + Reaction Bar + Playback Bar */}
        <div className="lg:col-span-7">
          <TalkingStage3D
            character={character}
            reaction={reaction}
            customGlbUrl={customGlbUrl}
            background={selectedBackground}
            aspectRatio={aspectRatio}
            qualityMode={renderQuality}
            paused={isExporting}
            isPlaying={isPlaying}
            isRecording={recState === 'recording'}
            liveMicLevel={liveMicLevel}
            getPlaybackTimeSec={getPlaybackTimeSec}
            visemeTimeline={visemeTimeline}
            subtitles={subtitles}
            subtitleSettings={subtitleSettings}
            onRigReady={(root) => {
              activeRigRootRef.current = root;
            }}
          />

          {/* Live 10-Reaction Picker (Works on ALL 20 Characters & Baked into Exported Video!) */}
          <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#FF4D3D]" />
                <h2 className="text-sm font-bold text-slate-900">
                  Character Reaction · रिएक्शन
                </h2>
              </div>
              <span className="text-xs font-medium text-slate-500">
                {getReactionPreset(reaction).shortDesc}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {REACTION_PRESETS.map((r) => {
                const active = reaction === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onSelectReaction(r.id)}
                    className={`min-h-[40px] rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#FF4D3D] text-white shadow-sm'
                        : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {r.label} · {r.hindiLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Voice Recording & Audio Upload Deck (Thumb-Friendly + Drag & Drop) */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingAudio(true);
            }}
            onDragLeave={() => setIsDraggingAudio(false)}
            onDrop={handleAudioDrop}
            className={`mt-4 rounded-2xl border bg-white p-4 transition-colors sm:p-5 ${
              isDraggingAudio ? 'border-[#FF4D3D] bg-[#FF4D3D]/5' : 'border-slate-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900">Voice &amp; Audio Input</h2>
                <p className="truncate text-xs text-slate-500">
                  {isAnalyzingAudio
                    ? 'Analyzing audio for automatic lip sync...'
                    : recState === 'recording'
                      ? 'Recording your voice — speak naturally'
                      : recState === 'paused'
                        ? 'Recording paused'
                        : recState === 'ready'
                          ? uploadedFileName
                            ? `Auto lip sync ready · ${uploadedFileName}`
                            : 'Voice ready — lip sync matched automatically'
                          : `Record up to ${maxRecordingSec}s or upload MP3/WAV/M4A for auto lip sync`}
                </p>
              </div>
              <div className="font-mono-tabular text-sm font-semibold text-slate-900 shrink-0">
                {formatTimer(recState === 'ready' ? playbackTime : recSeconds)} /{' '}
                {formatTimer(recState === 'ready' ? durationSec : maxRecordingSec)}
              </div>
            </div>

            {isAnalyzingAudio && (
              <div className="mt-3 flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700">
                <Loader2 className="h-4 w-4 animate-spin text-[#FF4D3D]" />
                Generating automatic 3D lip-sync visemes from your audio...
              </div>
            )}

            {/* Live Microphone VU Level Bar */}
            {(recState === 'recording' || recState === 'paused') && (
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-[#FF4D3D] transition-all duration-75"
                  style={{ width: `${Math.max(4, Math.round(liveMicLevel * 100))}%` }}
                />
              </div>
            )}

            {/* Primary Recording & Audio Upload Buttons */}
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              {recState === 'idle' && (
                <>
                  <button
                    type="button"
                    disabled={isAnalyzingAudio}
                    onClick={handleStartRecording}
                    className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-5 text-sm font-bold text-white shadow-sm transition-transform hover:bg-[#EA3E2E] active:scale-[0.98] disabled:opacity-50 whitespace-nowrap"
                  >
                    <Mic className="h-5 w-5" />
                    Record Voice
                  </button>
                  <label className="inline-flex min-h-[48px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-900 bg-slate-900 px-5 text-sm font-bold text-white transition-colors hover:bg-slate-800 whitespace-nowrap">
                    <Upload className="h-4 w-4" />
                    Upload Audio (Auto Lip Sync)
                    <input
                      type="file"
                      accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.aac"
                      onChange={handleUploadAudioFile}
                      className="hidden"
                    />
                  </label>
                </>
              )}

              {(recState === 'recording' || recState === 'paused') && (
                <>
                  <button
                    type="button"
                    onClick={handleStopRecording}
                    className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 text-sm font-bold text-white hover:bg-slate-800 whitespace-nowrap"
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
                      className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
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
                    className="flex h-[48px] w-[48px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </>
              )}

              {recState === 'ready' && (
                <>
                  {/* Synchronized Play / Pause */}
                  <button
                    type="button"
                    onClick={isPlaying ? handlePausePlayback : handlePlay}
                    className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-5 text-sm font-bold text-white shadow-sm hover:bg-[#EA3E2E] whitespace-nowrap"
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

                  <button
                    type="button"
                    onClick={handleRestartPlayback}
                    title="Restart playback"
                    aria-label="Restart playback"
                    className="flex h-[48px] w-[48px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={handleStopPlayback}
                    title="Stop playback"
                    aria-label="Stop playback"
                    className="flex h-[48px] w-[48px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  >
                    <Square className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={handleStartRecording}
                    className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Mic className="h-4 w-4 text-[#FF4D3D]" />
                    Re-record
                  </button>

                  <label className="inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap">
                    <Upload className="h-4 w-4 text-slate-700" />
                    Upload Audio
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
                    className="flex h-[48px] w-[48px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>

            {/* Scrubber & Volume Bar when Audio is Recorded */}
            {recState === 'ready' && durationSec > 0 && (
              <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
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
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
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
                className="mt-3 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span>{micError}</span>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Studio Controls (Export, Backgrounds, Subtitles, Audio/3D) */}
        <div className="rounded-2xl border border-slate-200 bg-white lg:col-span-5">
          {/* Segmented Studio Panel Tabs */}
          <div className="grid grid-cols-4 gap-1 border-b border-slate-200 p-2">
            {(
              [
                { id: 'export', label: 'Export', icon: Film },
                { id: 'background', label: 'Scene', icon: ImageIcon },
                { id: 'subtitles', label: 'Captions', icon: Subtitles },
                { id: 'audio', label: 'Audio', icon: SlidersHorizontal },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-xs font-semibold transition-colors sm:flex-row sm:gap-1.5 ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="p-4 sm:p-5">
            {/* TAB 1: VIDEO EXPORT */}
            {activeTab === 'export' && (
              <div className="space-y-5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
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
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        <div className="font-mono-tabular text-sm font-bold">{opt.label}</div>
                        <div
                          className={`text-[11px] ${
                            aspectRatio === opt.id ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          {opt.sub}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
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
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-xs font-bold">{q.label}</div>
                        <div
                          className={`text-[11px] ${
                            exportQuality === q.id ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          {q.sub}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Generate Video CTA */}
                <div>
                  <button
                    type="button"
                    disabled={!audioBuffer || isExporting}
                    onClick={handleGenerateVideo}
                    className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#EA3E2E] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                  >
                    {isExporting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Generating Video ({exportProgress}%)
                      </>
                    ) : (
                      <>
                        <Film className="h-4 w-4" />
                        Generate Video
                      </>
                    )}
                  </button>
                  {!audioBuffer && (
                    <p className="mt-2 text-center text-xs text-slate-500">
                      Record your voice first to enable video export.
                    </p>
                  )}
                </div>

                {/* Export Progress Bar with Clean Cancel Button */}
                {isExporting && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700">
                      <span className="truncate">{exportStage}</span>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-mono-tabular font-bold">{exportProgress}%</span>
                        <button
                          type="button"
                          onClick={handleCancelExport}
                          className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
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
                    className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                    <span>{exportError}</span>
                  </div>
                )}

                {/* Generated Video Preview, Download & Share */}
                {exportedVideo && exportedVideoUrl && (
                  <div className="space-y-3 border-t border-slate-200 pt-4">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                        <CheckCircle2 className="h-4 w-4" />
                        Video ready
                      </span>
                      <span className="font-mono-tabular text-slate-500">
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
                        className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 whitespace-nowrap"
                      >
                        <Download className="h-4 w-4" />
                        Download {exportedVideo.extension.toUpperCase()}
                      </button>
                      <button
                        type="button"
                        onClick={handleShareVideo}
                        className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-900 hover:bg-slate-50 whitespace-nowrap"
                      >
                        <Share2 className="h-4 w-4" />
                        Share Video
                      </button>
                    </div>

                    {shareFeedback && (
                      <p className="text-xs leading-relaxed text-slate-600">{shareFeedback}</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: BACKGROUNDS */}
            {activeTab === 'background' && (
              <div>
                <p className="text-xs text-slate-600">
                  Switch stage backgrounds freely without changing your selected character or
                  recording.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {BACKGROUND_PRESETS.map((bg) => {
                    const active = bg.id === backgroundId;
                    return (
                      <button
                        key={bg.id}
                        type="button"
                        onClick={() => setBackgroundId(bg.id)}
                        className={`overflow-hidden rounded-xl border text-left transition-all ${
                          active
                            ? 'border-slate-900 ring-2 ring-slate-900/15'
                            : 'border-slate-200 hover:border-slate-300'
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
                        <div className="bg-white px-2.5 py-2 text-xs font-semibold text-slate-800 truncate">
                          {bg.name}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 3: SUBTITLES (HINDI & ENGLISH) */}
            {activeTab === 'subtitles' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-bold text-slate-900">Subtitles</p>
                    <p className="text-xs text-slate-500">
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
                      subtitleSettings.enabled ? 'bg-[#FF4D3D]' : 'bg-slate-200'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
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
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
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
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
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
                    className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                  >
                    + Add Line
                  </button>
                </div>

                {transcribeError && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    {transcribeError}
                  </div>
                )}

                {/* Style Customization: Position, Size, Text Color */}
                <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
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
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-slate-200 text-slate-700'
                          }`}
                        >
                          {pos}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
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
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-slate-200 text-slate-700'
                          }`}
                        >
                          {sz.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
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
                            : 'border-slate-200'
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
                      className="h-8 w-10 cursor-pointer rounded border border-slate-200"
                    />
                  </div>
                </div>

                {/* Editable Subtitle Segments */}
                {subtitles.length > 0 && (
                  <div className="max-h-52 space-y-2 overflow-y-auto border-t border-slate-100 pt-3">
                    {subtitles.map((seg, idx) => (
                      <div
                        key={seg.id}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-2.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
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
                          className="mt-1.5 min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: AUDIO, PERFORMANCE & GLB TOOLS */}
            {activeTab === 'audio' && (
              <div className="space-y-5">
                <div>
                  <div className="flex items-center gap-2">
                    <Music className="h-4 w-4 text-slate-700" />
                    <p className="text-xs font-bold text-slate-900">
                      Background Music (Off by Default)
                    </p>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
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
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 3D Mobile Performance Mode */}
                <div className="border-t border-slate-100 pt-4">
                  <p className="text-xs font-bold text-slate-900">3D Graphics Quality</p>
                  <p className="mt-0.5 text-xs text-slate-500">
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
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* GLB Model Integration & Export */}
                <div className="border-t border-slate-100 pt-4">
                  <div className="flex items-center gap-2">
                    <Box className="h-4 w-4 text-slate-700" />
                    <p className="text-xs font-bold text-slate-900">GLB / GLTF 3D Asset Tools</p>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Export this character as a standard .glb model or load your own rigged GLB
                    avatar with ARKit / Oculus viseme blendshapes.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleExportGlb}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download {character.name}.glb
                    </button>
                    <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50">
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
                        className="min-h-[42px] rounded-xl px-3 text-xs font-semibold text-red-600 hover:bg-red-50"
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
    </div>
  );
};
