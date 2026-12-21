import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Smile,
  Sparkles,
  Square,
  Upload,
  Volume2,
  Waves,
} from 'lucide-react';
import {
  DEMO_EMOTIONS,
  DEMO_EMOTION_MAP,
  DEMO_MOUTH_SHAPES,
  DEMO_MOUTH_SHAPE_MAP,
  LIP_SYNC_PIPELINE_STEPS,
  type AudioReactiveMetrics,
  type DemoEmotionId,
  type DemoMode,
  type DemoMouthShapeId,
} from '../config/lipSyncDemoConfig';

const LazyLipSyncDemoCanvas = lazy(() => import('./LipSyncDemoCanvas'));

const MAX_RECORD_MS = 15000;

interface PipelineDiagramProps {
  activeStep: number;
  onSelectStep: (idx: number) => void;
}

const StepGraphic: React.FC<{ step: number; active: boolean }> = ({ step, active }) => {
  if (step === 0) {
    return (
      <div className="flex h-10 items-end justify-center gap-1">
        {[0.4, 0.9, 0.55, 1, 0.65, 0.35, 0.8].map((h, i) => (
          <span
            key={i}
            className={`w-1.5 rounded-full transition-all duration-300 ${
              active ? 'bg-sky-400 animate-pulse' : 'bg-slate-600'
            }`}
            style={{
              height: `${Math.round(h * 34)}px`,
              animationDelay: `${i * 90}ms`,
            }}
          />
        ))}
      </div>
    );
  }
  if (step === 1) {
    return (
      <div className="flex h-10 items-end justify-center gap-1.5">
        {['L', 'M', 'H'].map((band, i) => (
          <div key={band} className="flex flex-col items-center gap-0.5">
            <span
              className={`w-3.5 rounded-t-sm transition-all duration-500 ${
                active ? (i === 0 ? 'bg-sky-400' : i === 1 ? 'bg-indigo-400' : 'bg-violet-400') : 'bg-slate-600'
              }`}
              style={{ height: active ? `${[22, 30, 18][i]}px` : '10px' }}
            />
          </div>
        ))}
      </div>
    );
  }
  if (step === 2) {
    return (
      <div className="flex h-10 items-center justify-center gap-1.5 font-mono-tabular text-[11px] font-bold">
        {['AA', 'OH', 'EE'].map((v, i) => (
          <span
            key={v}
            className={`rounded-md px-1.5 py-1 transition-colors ${
              active && i === 1
                ? 'bg-violet-500 text-white'
                : active
                  ? 'bg-white/15 text-sky-200'
                  : 'bg-white/5 text-slate-400'
            }`}
          >
            {v}
          </span>
        ))}
      </div>
    );
  }
  if (step === 3) {
    return (
      <div className="flex h-10 items-center justify-center">
        <svg viewBox="0 0 64 36" className="h-9 w-16" aria-hidden="true">
          <ellipse
            cx="32"
            cy="18"
            rx={active ? 18 : 14}
            ry={active ? 12 : 4}
            fill="#3B0B14"
            stroke={active ? '#A78BFA' : '#64748B'}
            strokeWidth="3"
          />
          {active && <rect x="21" y="9" width="22" height="4" rx="2" fill="#FFFDF9" />}
          {active && <ellipse cx="32" cy="23" rx="8" ry="4" fill="#F46C7E" />}
        </svg>
      </div>
    );
  }
  return (
    <div className="flex h-10 items-center justify-center">
      <span
        className={`inline-flex h-9 w-9 items-center justify-center rounded-full border-2 transition-colors ${
          active
            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
            : 'border-slate-600 bg-white/5 text-slate-400'
        }`}
      >
        <Play className="h-4 w-4 fill-current" />
      </span>
    </div>
  );
};

export const LipSyncPipelineTimeline: React.FC<PipelineDiagramProps> = ({
  activeStep,
  onSelectStep,
}) => (
  <div className="mt-5">
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
      {LIP_SYNC_PIPELINE_STEPS.map((s, idx) => {
        const isActive = activeStep === idx;
        return (
          <button
            key={s.number}
            type="button"
            onClick={() => onSelectStep(idx)}
            className={`group flex flex-col justify-between rounded-2xl border p-4 text-left transition-all ${
              isActive
                ? 'border-sky-400/70 bg-gradient-to-b from-[#1A2454] to-[#121636] text-white shadow-[0_8px_24px_rgba(56,189,248,0.16)]'
                : 'border-slate-800 bg-[#0D122A] text-slate-300 hover:border-slate-600'
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-tabular text-[11px] font-bold text-sky-300">
                  STEP {s.number}
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-wide text-violet-300">
                  {s.tag}
                </span>
              </div>
              <div className="my-3 flex items-center justify-center rounded-xl bg-black/25 py-2">
                <StepGraphic step={idx} active={isActive} />
              </div>
              <h3 className="text-sm font-extrabold text-white">{s.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-300/90">{s.shortDesc}</p>
            </div>
          </button>
        );
      })}
    </div>

    {/* Visual progress rail */}
    <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-800/80" aria-hidden="true">
      <div
        className="h-full rounded-full bg-gradient-to-r from-sky-400 via-indigo-400 to-violet-500 transition-all duration-500"
        style={{ width: `${((activeStep + 1) / LIP_SYNC_PIPELINE_STEPS.length) * 100}%` }}
      />
    </div>
  </div>
);

interface AiLipSyncDemoSectionProps {
  externalMouthSelect?: { id: DemoMouthShapeId; tick: number } | null;
}

export const AiLipSyncDemoSection: React.FC<AiLipSyncDemoSectionProps> = ({
  externalMouthSelect,
}) => {
  const [reducedMotion, setReducedMotion] = useState(false);
  const [mode, setMode] = useState<DemoMode>('auto');
  const [isPlaying, setIsPlaying] = useState(true);
  const [restartTick, setRestartTick] = useState(0);
  const [selectedEmotion, setSelectedEmotion] = useState<DemoEmotionId>('happy');
  const [selectedMouth, setSelectedMouth] = useState<DemoMouthShapeId>('wide_open');
  const [autoBeatLabel, setAutoBeatLabel] = useState('Neutral · Ready');

  // Optional local client-side audio-reactive state (100% browser-local, never uploaded)
  const [audioFileName, setAudioFileName] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [audioLevelUi, setAudioLevelUi] = useState(0);

  const audioMetricsRef = useRef<AudioReactiveMetrics>({
    active: false,
    energy: 0,
    low: 0,
    mid: 0,
    high: 0,
  });
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const recTimeoutRef = useRef<number | null>(null);
  const analyserRafRef = useRef<number>(0);
  const objectUrlRef = useRef<string | null>(null);
  const demoCardRef = useRef<HTMLDivElement | null>(null);

  // Detect prefers-reduced-motion cleanly
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => {
      setReducedMotion(mq.matches);
      if (mq.matches) setIsPlaying(false);
    };
    apply();
    mq.addEventListener?.('change', apply);
    return () => mq.removeEventListener?.('change', apply);
  }, []);

  // Allow external viseme cards below to jump straight to that mouth shape in the 3D demo
  useEffect(() => {
    if (!externalMouthSelect) return;
    setMode('mouth');
    setSelectedMouth(externalMouthSelect.id);
    setIsPlaying(false);
    demoCardRef.current?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
  }, [externalMouthSelect, reducedMotion]);

  const stopAnalyserLoop = useCallback(() => {
    if (analyserRafRef.current) {
      cancelAnimationFrame(analyserRafRef.current);
      analyserRafRef.current = 0;
    }
    audioMetricsRef.current.active = false;
    audioMetricsRef.current.energy = 0;
    setAudioLevelUi(0);
  }, []);

  const releaseMicrophone = useCallback(() => {
    if (recTimeoutRef.current !== null) {
      window.clearTimeout(recTimeoutRef.current);
      recTimeoutRef.current = null;
    }
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    } catch {
      // Ignore stop error
    }
    mediaRecorderRef.current = null;
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    setIsRecording(false);
  }, []);

  const releaseAudioResources = useCallback(() => {
    stopAnalyserLoop();
    releaseMicrophone();
    if (audioElRef.current) {
      try {
        audioElRef.current.pause();
      } catch {
        // Ignore
      }
      audioElRef.current = null;
    }
    setIsAudioPlaying(false);
    if (audioCtxRef.current) {
      try {
        void audioCtxRef.current.close();
      } catch {
        // Ignore
      }
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
  }, [releaseMicrophone, stopAnalyserLoop]);

  useEffect(() => {
    return () => {
      releaseAudioResources();
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, [releaseAudioResources]);

  const startAnalyserLoop = useCallback((analyser: AnalyserNode) => {
    stopAnalyserLoop();
    const data = new Uint8Array(analyser.frequencyBinCount);
    let lastUiTick = 0;

    const tick = (now: number) => {
      analyser.getByteFrequencyData(data);
      let sum = 0;
      let low = 0;
      let mid = 0;
      let high = 0;
      const len = data.length;
      const lowEnd = Math.max(1, Math.floor(len * 0.14));
      const midEnd = Math.max(lowEnd + 1, Math.floor(len * 0.48));
      for (let i = 0; i < len; i++) {
        const v = data[i] / 255;
        sum += v;
        if (i < lowEnd) low += v;
        else if (i < midEnd) mid += v;
        else high += v;
      }
      const energy = Math.min(1, (sum / Math.max(1, len)) * 2.4);
      audioMetricsRef.current = {
        active: true,
        energy,
        low: low / lowEnd,
        mid: mid / Math.max(1, midEnd - lowEnd),
        high: high / Math.max(1, len - midEnd),
      };
      if (now - lastUiTick > 90) {
        lastUiTick = now;
        setAudioLevelUi(Math.round(energy * 100));
      }
      analyserRafRef.current = requestAnimationFrame(tick);
    };
    analyserRafRef.current = requestAnimationFrame(tick);
  }, [stopAnalyserLoop]);

  const handleUploadAudio = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAudioError(null);
    releaseAudioResources();
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    setAudioUrl(url);
    setAudioFileName(file.name);
    setMode('audio');
    setIsPlaying(false);
  };

  const handlePlayUploadedAudio = async () => {
    if (!audioUrl) return;
    setAudioError(null);
    if (isAudioPlaying) {
      releaseAudioResources();
      return;
    }
    try {
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const audioEl = new Audio(audioUrl);
      audioEl.crossOrigin = 'anonymous';
      audioElRef.current = audioEl;
      const source = ctx.createMediaElementSource(audioEl);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.7;
      source.connect(analyser);
      analyser.connect(ctx.destination);
      analyserRef.current = analyser;

      audioEl.onended = () => {
        stopAnalyserLoop();
        setIsAudioPlaying(false);
      };
      await ctx.resume();
      await audioEl.play();
      setIsAudioPlaying(true);
      startAnalyserLoop(analyser);
    } catch {
      releaseAudioResources();
      setAudioError('Could not play this audio file in your browser. Try MP3, WAV, or WebM.');
    }
  };

  const handleToggleRecord = async () => {
    setAudioError(null);
    if (isRecording) {
      releaseMicrophone();
      stopAnalyserLoop();
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setAudioError('Microphone capture is not supported in this browser. Upload an audio file instead.');
      return;
    }
    releaseAudioResources();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      setMode('audio');
      setIsPlaying(false);

      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.65;
      source.connect(analyser);
      analyserRef.current = analyser;
      startAnalyserLoop(analyser);

      recChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stopAnalyserLoop();
        const blob = new Blob(recChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size > 0) {
          if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
          const url = URL.createObjectURL(blob);
          objectUrlRef.current = url;
          setAudioUrl(url);
          setAudioFileName('Local mic sample (not uploaded)');
        }
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        try {
          void ctx.close();
        } catch {
          // Ignore
        }
        audioCtxRef.current = null;
        setIsRecording(false);
      };

      recorder.start();
      setIsRecording(true);
      recTimeoutRef.current = window.setTimeout(() => {
        releaseMicrophone();
      }, MAX_RECORD_MS);
    } catch {
      releaseAudioResources();
      setAudioError('Microphone permission was denied. You can still upload an audio file or try the built-in demos.');
    }
  };

  const handleModeChange = (nextMode: DemoMode) => {
    if (nextMode !== 'audio') {
      releaseAudioResources();
    }
    setMode(nextMode);
    if (nextMode === 'auto' && !reducedMotion) {
      setIsPlaying(true);
    }
  };

  const handleAutoBeatChange = useCallback(
    (label: string, mouth: DemoMouthShapeId, emotion: DemoEmotionId) => {
      setAutoBeatLabel(label);
      setSelectedMouth(mouth);
      setSelectedEmotion(emotion);
    },
    []
  );

  const activeMouthInfo = DEMO_MOUTH_SHAPE_MAP[selectedMouth];
  const activeEmotionInfo = DEMO_EMOTION_MAP[selectedEmotion];

  const statusText =
    mode === 'audio'
      ? isRecording
        ? 'Listening (Local Mic)'
        : isAudioPlaying
          ? 'Audio-Reactive Preview'
          : 'Audio Preview Ready'
      : mode === 'emotion'
        ? `Emotion: ${activeEmotionInfo.label}`
        : mode === 'mouth'
          ? `Mouth: ${activeMouthInfo.label}`
          : reducedMotion
            ? 'Reduced Motion'
            : isPlaying
              ? 'Auto Talking · Silent Demo'
              : 'Paused';

  return (
    <div ref={demoCardRef} className="mt-5">
      {/* Clear separation banner: demo preview vs production engine */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/80 px-4 py-2.5 text-xs text-indigo-950">
        <p className="font-medium">
          <span className="font-extrabold">Interactive Concept Preview:</span>{' '}
          The animation below runs locally in your browser (silent by default) to showcase mouth shapes and expressions. Real voice-to-video rendering runs inside TALK3D Studio.
        </p>
        <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-700">
          <Sparkles className="h-3.5 w-3.5" />
          No login required
        </span>
      </div>

      {/* Main Dark Navy / Blue / Purple Interactive Showcase */}
      <div className="overflow-hidden rounded-3xl border border-indigo-900/60 bg-gradient-to-br from-[#070B1C] via-[#10183B] to-[#23144A] shadow-[0_24px_60px_rgba(15,23,42,0.28)]">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* LEFT / CENTER: Large 3D Character Stage */}
          <div className="relative flex flex-col justify-between p-4 sm:p-6 lg:col-span-7">
            {/* Top Status Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 rounded-lg bg-slate-950/60 px-3 py-1.5 text-xs font-semibold text-sky-200 backdrop-blur-sm">
                <span
                  className={`h-2 w-2 rounded-full ${
                    (mode === 'auto' && isPlaying) || isAudioPlaying || isRecording
                      ? 'bg-emerald-400 animate-pulse'
                      : 'bg-amber-400'
                  }`}
                />
                <span>{statusText}</span>
              </div>
              <div className="font-mono-tabular rounded-lg bg-slate-950/60 px-2.5 py-1 text-[11px] font-bold text-violet-200 backdrop-blur-sm">
                {activeMouthInfo.label} · {activeMouthInfo.visemeCode}
              </div>
            </div>

            {/* 3D Viewport */}
            <div className="relative my-3 aspect-[4/4] w-full max-h-[430px] overflow-hidden rounded-2xl border border-white/10 bg-[radial-gradient(circle_at_50%_38%,rgba(99,102,241,0.34),rgba(14,165,233,0.1)_48%,rgba(5,8,22,0.65)_100%)] sm:aspect-[5/4] lg:h-[420px] lg:aspect-auto">
              <Suspense
                fallback={
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-xs font-semibold text-sky-200">
                    <div className="h-8 w-8 animate-spin rounded-full border-2 border-sky-400/30 border-t-sky-300" />
                    <span>Loading 3D Demo Avatar...</span>
                  </div>
                }
              >
                <LazyLipSyncDemoCanvas
                  mode={mode}
                  isPlaying={isPlaying}
                  restartTick={restartTick}
                  selectedEmotion={selectedEmotion}
                  selectedMouth={selectedMouth}
                  reducedMotion={reducedMotion}
                  audioMetricsRef={audioMetricsRef}
                  onAutoBeatChange={handleAutoBeatChange}
                />
              </Suspense>

              {/* Subtle bottom beat caption */}
              <div className="pointer-events-none absolute right-3 bottom-3 left-3 flex items-center justify-between gap-2 text-[11px] text-slate-200/90">
                <span className="rounded-md bg-slate-950/65 px-2.5 py-1 backdrop-blur-sm">
                  {mode === 'auto'
                    ? autoBeatLabel
                    : mode === 'emotion'
                      ? `${activeEmotionInfo.label} Expression`
                      : mode === 'mouth'
                        ? `${activeMouthInfo.label} (${activeMouthInfo.phoneticExample})`
                        : `Local audio level: ${audioLevelUi}%`}
                </span>
                <span className="hidden rounded-md bg-slate-950/65 px-2 py-1 text-sky-200/80 backdrop-blur-sm sm:inline">
                  Move pointer to look around
                </span>
              </div>
            </div>

            {/* Playback Controls */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setMode('auto');
                  setIsPlaying((prev) => (mode === 'auto' ? !prev : true));
                }}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#FF4D3D] to-[#E11D48] px-4 text-xs font-bold text-white shadow-sm transition-transform hover:opacity-95 active:scale-[0.98]"
              >
                {mode === 'auto' && isPlaying ? (
                  <>
                    <Pause className="h-4 w-4" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 fill-current" />
                    Play Demo
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  releaseAudioResources();
                  setMode('auto');
                  setRestartTick((n) => n + 1);
                  setIsPlaying(true);
                }}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3.5 text-xs font-semibold text-white hover:bg-white/15"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restart
              </button>
              <span className="ml-auto text-[11px] text-slate-300/80">
                {reducedMotion ? 'Reduced motion active — click Play to step' : 'Silent looping preview'}
              </span>
            </div>
          </div>

          {/* RIGHT / BELOW: Interactive Mode & Shape Controls */}
          <div className="flex flex-col border-t border-white/10 bg-[#0A0F24]/80 p-4 sm:p-6 lg:col-span-5 lg:border-t-0 lg:border-l">
            {/* Mode Tabs */}
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-950/70 p-1 sm:grid-cols-4 lg:grid-cols-2">
              {[
                { id: 'auto' as DemoMode, label: 'Auto Demo', icon: Sparkles },
                { id: 'emotion' as DemoMode, label: 'Emotions', icon: Smile },
                { id: 'mouth' as DemoMode, label: 'Mouth Shapes', icon: Volume2 },
                { id: 'audio' as DemoMode, label: 'Your Audio', icon: Waves },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = mode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleModeChange(tab.id)}
                    className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition-colors ${
                      active
                        ? 'bg-gradient-to-r from-sky-500 to-violet-600 text-white'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Panel Body */}
            <div className="mt-4 flex-1">
              {mode === 'auto' && (
                <div className="space-y-3 text-xs text-slate-200">
                  <p className="text-sm font-extrabold text-white">Mode A — Automatic Talking Demo</p>
                  <p className="leading-relaxed text-slate-300">
                    Watch the 3D avatar cycle silently through natural talking mouth shapes, eye
                    blinking, breathing, eyebrow motion, smiling, and surprised expressions.
                  </p>
                  <div className="space-y-1.5 rounded-xl border border-white/10 bg-white/5 p-3">
                    <p className="font-mono-tabular text-[11px] font-bold uppercase tracking-wide text-sky-300">
                      Now Playing
                    </p>
                    <p className="text-sm font-bold text-white">{autoBeatLabel}</p>
                    <p className="text-[11px] text-slate-400">
                      Expression: {activeEmotionInfo.label} · Shape: {activeMouthInfo.label}
                    </p>
                  </div>
                  <p className="pt-1 text-[11px] leading-relaxed text-slate-400">
                    Switch to <strong className="text-slate-200">Emotions</strong>,{' '}
                    <strong className="text-slate-200">Mouth Shapes</strong>, or{' '}
                    <strong className="text-slate-200">Your Audio</strong> to take control directly.
                  </p>
                </div>
              )}

              {mode === 'emotion' && (
                <div>
                  <p className="text-sm font-extrabold text-white">Mode B — Emotion Demo</p>
                  <p className="mt-1 text-xs text-slate-300">
                    Click any expression to transition eyes, brows, mouth, head tilt, and arms smoothly:
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {DEMO_EMOTIONS.map((em) => {
                      const active = selectedEmotion === em.id;
                      return (
                        <button
                          key={em.id}
                          type="button"
                          onClick={() => {
                            setSelectedEmotion(em.id);
                            setSelectedMouth(em.defaultMouth);
                          }}
                          className={`min-h-[44px] rounded-xl border px-3 py-2 text-left transition-all ${
                            active
                              ? 'border-sky-400 bg-sky-500/20 text-white'
                              : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
                          }`}
                        >
                          <span className="block text-xs font-extrabold">{em.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-3 rounded-xl border border-white/10 bg-white/5 p-3 text-xs leading-relaxed text-slate-300">
                    <span className="font-bold text-sky-300">{activeEmotionInfo.label}:</span>{' '}
                    {activeEmotionInfo.description}
                  </p>
                </div>
              )}

              {mode === 'mouth' && (
                <div>
                  <p className="text-sm font-extrabold text-white">Mode C — Mouth Shape Demo</p>
                  <p className="mt-1 text-xs text-slate-300">
                    Tap any mouth shape to inspect jaw drop, teeth, tongue, and lip curvature:
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {DEMO_MOUTH_SHAPES.map((m) => {
                      const active = selectedMouth === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setSelectedMouth(m.id)}
                          className={`min-h-[44px] rounded-xl border px-3 py-2 text-left transition-all ${
                            active
                              ? 'border-violet-400 bg-violet-500/25 text-white'
                              : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
                          }`}
                        >
                          <span className="block text-xs font-extrabold">{m.label}</span>
                          <span className="font-mono-tabular text-[10px] text-sky-300/90">
                            {m.visemeCode}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-3 rounded-xl border border-white/10 bg-white/5 p-3 text-xs text-slate-300">
                    <p className="font-bold text-white">
                      {activeMouthInfo.label}{' '}
                      <span className="font-mono-tabular text-violet-300">
                        ({activeMouthInfo.phoneticExample})
                      </span>
                    </p>
                    <p className="mt-1 leading-relaxed">{activeMouthInfo.description}</p>
                  </div>
                </div>
              )}

              {mode === 'audio' && (
                <div className="space-y-3 text-xs text-slate-200">
                  <p className="text-sm font-extrabold text-white">
                    Audio-Reactive Visual Preview (Optional)
                  </p>
                  <p className="rounded-lg border border-amber-400/30 bg-amber-500/10 p-2.5 text-[11px] leading-relaxed text-amber-100">
                    Amplitude &amp; frequency visual preview running strictly inside your browser —
                    not phoneme-accurate Studio sync. Recordings are never uploaded or transmitted.
                  </p>

                  <div className="flex flex-wrap gap-2">
                    <label className="inline-flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 text-xs font-bold text-white hover:bg-white/15">
                      <Upload className="h-3.5 w-3.5" />
                      Upload Audio
                      <input
                        type="file"
                        accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm"
                        onChange={handleUploadAudio}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => void handleToggleRecord()}
                      className={`inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold text-white transition-colors ${
                        isRecording
                          ? 'bg-red-600 hover:bg-red-500'
                          : 'border border-sky-400/40 bg-sky-500/20 hover:bg-sky-500/30'
                      }`}
                    >
                      {isRecording ? (
                        <>
                          <MicOff className="h-3.5 w-3.5" />
                          Stop Mic
                        </>
                      ) : (
                        <>
                          <Mic className="h-3.5 w-3.5" />
                          Record Sample
                        </>
                      )}
                    </button>
                  </div>

                  {audioUrl && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 p-3">
                      <span className="truncate text-[11px] font-semibold text-sky-200">
                        {audioFileName}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handlePlayUploadedAudio()}
                        className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg bg-[#FF4D3D] px-3 text-[11px] font-bold text-white hover:bg-[#EA3E2E]"
                      >
                        {isAudioPlaying ? (
                          <>
                            <Square className="h-3 w-3 fill-current" />
                            Stop
                          </>
                        ) : (
                          <>
                            <Play className="h-3 w-3 fill-current" />
                            Play
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {/* Simple live energy bar */}
                  <div>
                    <div className="mb-1 flex justify-between text-[11px] text-slate-300">
                      <span>Live Energy Response</span>
                      <span className="font-mono-tabular">{audioLevelUi}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-400 to-violet-500 transition-[width] duration-75"
                        style={{ width: `${audioLevelUi}%` }}
                      />
                    </div>
                  </div>

                  {audioError && (
                    <p className="rounded-lg border border-red-400/30 bg-red-500/15 p-2.5 text-[11px] text-red-100">
                      {audioError}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Compact feature bullets */}
            <ul className="mt-5 grid grid-cols-2 gap-2 border-t border-white/10 pt-4 text-[11px] text-slate-300">
              <li className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
                8 mouth shapes
              </li>
              <li className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
                6 live expressions
              </li>
              <li className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Auto blink &amp; breathing
              </li>
              <li className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                Mobile WebGL safe
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
