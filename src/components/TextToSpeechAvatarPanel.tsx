import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Crown,
  Film,
  Loader2,
  Lock,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Sliders,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type {
  CharacterConfig,
  CreditWalletState,
  ReactionType,
  TtsVoiceItem,
} from '../types/talk3d';
import {
  fetchTtsHealth,
  fetchTtsVoices,
  getTtsConfigStatus,
  synthesizeTtsSpeech,
  TTS_DEFAULT_MAX_TEXT_CHARS,
  TTS_PITCH_MAX,
  TTS_PITCH_MIN,
  TTS_RATE_MAX,
  TTS_RATE_MIN,
  TTS_VOLUME_MAX,
  TTS_VOLUME_MIN,
  TtsApiError,
} from '../services/ttsService';

interface TextToSpeechAvatarPanelProps {
  isSignedIn: boolean;
  wallet: CreditWalletState | null;
  characters: CharacterConfig[];
  selectedCharacter: CharacterConfig;
  reaction: ReactionType;
  onSelectCharacter: (char: CharacterConfig) => void;
  onOpenModelPicker: () => void;
  onOpenPlans?: () => void;
  onAudioGenerated: (audioBlob: Blob, meta: { voiceName: string; textSnippet: string }) => Promise<void>;
  hasAudioReady: boolean;
  activeAudioSource: 'tts' | 'recording' | 'upload' | null;
  isPlaying: boolean;
  playbackTime: number;
  durationSec: number;
  playbackError: string | null;
  onPlay: () => void;
  onPause: () => void;
  onRestart: () => void;
  onSeek: (timeSec: number) => void;
  isExporting: boolean;
  exportProgress: number;
  hasEnoughVideoCredits: boolean;
  videoCreditCost: number;
  onExportVideo: () => void;
  exportedVideoUrl: string | null;
  exportedExtension?: string;
  onDownloadVideo: () => void;
}

function formatSec(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const TextToSpeechAvatarPanel: React.FC<TextToSpeechAvatarPanelProps> = ({
  isSignedIn,
  wallet,
  characters,
  selectedCharacter,
  reaction,
  onSelectCharacter,
  onOpenModelPicker,
  onOpenPlans,
  onAudioGenerated,
  hasAudioReady,
  activeAudioSource,
  isPlaying,
  playbackTime,
  durationSec,
  playbackError,
  onPlay,
  onPause,
  onRestart,
  onSeek,
  isExporting,
  exportProgress,
  hasEnoughVideoCredits,
  videoCreditCost,
  onExportVideo,
  exportedVideoUrl,
  exportedExtension = 'mp4',
  onDownloadVideo,
}) => {
  const configStatus = useMemo(() => getTtsConfigStatus(), []);

  const sub = wallet?.subscription ?? null;
  const isSubscriptionExpired = Boolean(
    isSignedIn &&
      sub &&
      (sub.status === 'expired' ||
        (sub.status === 'active' && Number(sub.expiresAtMs) <= Date.now()))
  );
  const hasActivePremium = Boolean(
    isSignedIn &&
      wallet?.accountTier === 'paid' &&
      sub?.status === 'active' &&
      Number(sub.expiresAtMs) > Date.now()
  );

  const [text, setText] = useState('');
  const [maxTextChars, setMaxTextChars] = useState(TTS_DEFAULT_MAX_TEXT_CHARS);
  const [voices, setVoices] = useState<TtsVoiceItem[]>([]);
  const [loadingVoices, setLoadingVoices] = useState(false);
  const [voicesError, setVoicesError] = useState<string | null>(null);

  const [selectedLanguageCode, setSelectedLanguageCode] = useState('');
  const [selectedGender, setSelectedGender] = useState<string>('All');
  const [selectedVoiceId, setSelectedVoiceId] = useState('');

  const [rate, setRate] = useState(0);
  const [pitch, setPitch] = useState(0);
  const [volume, setVolume] = useState(0);

  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [ttsError, setTtsError] = useState<string | null>(null);
  const [ttsStatusMsg, setTtsStatusMsg] = useState<string | null>(null);

  const loadBackendConfigAndVoices = async () => {
    if (!hasActivePremium || !configStatus.valid) return;
    setLoadingVoices(true);
    setVoicesError(null);
    try {
      const [healthRes, voiceList] = await Promise.all([
        fetchTtsHealth().catch(() => null),
        fetchTtsVoices({ subscriptionExpiredHint: isSubscriptionExpired }),
      ]);
      if (healthRes && typeof healthRes.maxTextChars === 'number' && healthRes.maxTextChars > 0) {
        setMaxTextChars(healthRes.maxTextChars);
      }
      setVoices(voiceList);
      if (voiceList.length === 0) {
        setVoicesError('No voices were returned by the TTS server.');
      }
    } catch (err) {
      if (err instanceof TtsApiError) {
        setVoicesError(err.message);
      } else {
        setVoicesError('Could not load voices from the HostStack TTS server.');
      }
    } finally {
      setLoadingVoices(false);
    }
  };

  useEffect(() => {
    if (hasActivePremium && configStatus.valid) {
      void loadBackendConfigAndVoices();
    } else {
      setVoices([]);
      setVoicesError(null);
    }
  }, [hasActivePremium, configStatus.valid]);

  // Language options strictly derived from backend voice list
  const languages = useMemo(() => {
    const seen = new Map<string, { languageCode: string; language: string }>();
    for (const v of voices) {
      if (!seen.has(v.languageCode)) {
        seen.set(v.languageCode, {
          languageCode: v.languageCode,
          language: v.language || v.languageCode,
        });
      }
    }
    return Array.from(seen.values());
  }, [voices]);

  // Auto-select initial language when backend voice list arrives
  useEffect(() => {
    if (languages.length === 0) {
      setSelectedLanguageCode('');
      return;
    }
    if (!languages.some((l) => l.languageCode === selectedLanguageCode)) {
      const hindi = languages.find((l) => l.languageCode === 'hi-IN');
      setSelectedLanguageCode((hindi || languages[0]).languageCode);
    }
  }, [languages, selectedLanguageCode]);

  const voicesForLanguage = useMemo(
    () => voices.filter((v) => v.languageCode === selectedLanguageCode),
    [voices, selectedLanguageCode]
  );

  // Male / Female options derived from backend voices for the chosen language
  const availableGenders = useMemo(() => {
    const set = new Set<string>();
    for (const v of voicesForLanguage) {
      if (v.gender) set.add(v.gender);
    }
    return Array.from(set);
  }, [voicesForLanguage]);

  useEffect(() => {
    if (selectedGender !== 'All' && !availableGenders.includes(selectedGender)) {
      setSelectedGender('All');
    }
  }, [availableGenders, selectedGender]);

  const filteredVoices = useMemo(() => {
    if (selectedGender === 'All') return voicesForLanguage;
    return voicesForLanguage.filter(
      (v) => v.gender.toLowerCase() === selectedGender.toLowerCase()
    );
  }, [voicesForLanguage, selectedGender]);

  useEffect(() => {
    if (filteredVoices.length === 0) {
      setSelectedVoiceId('');
      return;
    }
    if (!filteredVoices.some((v) => v.id === selectedVoiceId)) {
      setSelectedVoiceId(filteredVoices[0].id);
    }
  }, [filteredVoices, selectedVoiceId]);

  const selectedVoice = useMemo(
    () => voices.find((v) => v.id === selectedVoiceId) || null,
    [voices, selectedVoiceId]
  );

  const trimmedLen = text.trim().length;
  const rawLen = text.length;
  const isOverCharLimit = rawLen > maxTextChars || trimmedLen > maxTextChars;
  const hasNullChar = /\u0000/.test(text);

  const handleGenerateSpeech = async () => {
    setTtsError(null);
    setTtsStatusMsg(null);

    if (!isSignedIn) {
      setTtsError('Please sign in with Google to use Premium Text-to-Speech.');
      return;
    }
    if (!hasActivePremium) {
      setTtsError(
        isSubscriptionExpired
          ? 'Your Premium subscription has expired. Renew your plan to generate speech.'
          : 'Text-to-Speech is included with an active Monthly (₹299) or Yearly (₹2,999) subscription.'
      );
      return;
    }
    if (!configStatus.valid) {
      setTtsError(configStatus.errorMessage || 'TTS API URL is not configured.');
      return;
    }
    if (trimmedLen === 0) {
      setTtsError('Enter text to generate speech.');
      return;
    }
    if (hasNullChar) {
      setTtsError('Text contains unsupported control characters.');
      return;
    }
    if (isOverCharLimit) {
      setTtsError(`Text exceeds the ${maxTextChars} character limit.`);
      return;
    }
    if (!selectedVoiceId) {
      setTtsError('Select a language and voice from the list first.');
      return;
    }

    setIsSynthesizing(true);
    try {
      const mp3Blob = await synthesizeTtsSpeech(
        {
          text: text.trim(),
          voice: selectedVoiceId,
          rate,
          pitch,
          volume,
        },
        {
          maxTextChars,
          subscriptionExpiredHint: isSubscriptionExpired,
        }
      );

      await onAudioGenerated(mp3Blob, {
        voiceName: selectedVoice?.name || selectedVoiceId,
        textSnippet: text.trim().slice(0, 48),
      });

      setTtsStatusMsg(
        `Speech ready (${selectedVoice?.name || selectedVoiceId}) · Lip-sync connected to ${selectedCharacter.name} (0 extra credits deducted).`
      );
    } catch (err) {
      if (err instanceof TtsApiError) {
        setTtsError(err.message);
      } else {
        setTtsError(
          err instanceof Error
            ? err.message
            : 'Could not generate speech audio. Please try again.'
        );
      }
    } finally {
      setIsSynthesizing(false);
    }
  };

  return (
    <section
      aria-labelledby="talk3d-tts-heading"
      className="bg-white px-1 py-0.5 sm:px-1.5 dark:bg-[#131B31]"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="talk3d-tts-heading"
              className="text-sm font-bold text-slate-900 sm:text-base dark:text-white"
            >
              Text to Talking 3D Avatar
            </h2>
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 dark:text-amber-200">
              <Crown className="h-3 w-3" />
              Premium · 0 extra credits
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Type script in Hindi, English, or regional Indian languages, generate MP3 voice, preview 3D lip-sync, and export MP4.
          </p>
        </div>
      </div>

      {/* Premium Lock State (Frontend UX — HostStack backend verifies Firebase ID token & subscription independently) */}
      {!hasActivePremium ? (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/90 p-4 dark:border-amber-500/30">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
              <div>
                <p className="text-xs font-bold text-amber-950 dark:text-amber-100">
                  {!isSignedIn
                    ? 'Sign in & Upgrade to Unlock Text to Talking 3D Avatar'
                    : isSubscriptionExpired
                      ? 'Your Premium Subscription Has Expired'
                      : 'Included with TALK3D Premium Plans'}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
                  {!isSignedIn
                    ? 'Text-to-Speech is available exclusively for signed-in Monthly (₹299) and Yearly (₹2,999) subscribers at no extra credit cost.'
                    : isSubscriptionExpired
                      ? 'Renew your Monthly (₹299 / 30 days) or Yearly (₹2,999 / 365 days) plan to unlock Text-to-Speech with zero extra credits.'
                      : 'Free and Guest accounts cannot access Text-to-Speech. Upgrade to Monthly (₹299) or Yearly (₹2,999) to unlock neural voices with 0 extra credit deductions.'}
                </p>
              </div>
            </div>
            {onOpenPlans && (
              <button
                type="button"
                onClick={onOpenPlans}
                className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 whitespace-nowrap dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
              >
                <Crown className="h-3.5 w-3.5 text-amber-400" />
                {isSubscriptionExpired ? 'Renew Premium' : 'Upgrade Plan'}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          {/* API URL Configuration Notice (only shown if VITE_TALK3D_TTS_API_URL is unset or invalid/non-HTTPS) */}
          {!configStatus.valid && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
              <span>{configStatus.errorMessage}</span>
            </div>
          )}

          {/* 2. Existing 3D Character Selection */}
          <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50/80 p-3 sm:grid-cols-12 sm:items-center dark:border-slate-800/80 dark:bg-[#0E1528]/80">
            <div className="sm:col-span-4">
              <label
                htmlFor="tts-character-select"
                className="block text-[11px] font-bold text-slate-700 dark:text-slate-200"
              >
                3D Character for Lip-Sync
              </label>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Expression: <span className="font-semibold capitalize">{reaction}</span>
              </p>
            </div>
            <div className="flex items-center gap-2 sm:col-span-8">
              <select
                id="tts-character-select"
                value={selectedCharacter.id}
                onChange={(e) => {
                  const found = characters.find((c) => c.id === e.target.value);
                  if (found) onSelectCharacter(found);
                }}
                className="min-h-[40px] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800/80 dark:bg-[#131B31] dark:text-white dark:focus:border-[#8B5CF6]"
              >
                {characters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.emotionLabel}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={onOpenModelPicker}
                className="min-h-[40px] shrink-0 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100 whitespace-nowrap dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#1E293B]"
              >
                Browse All
              </button>
            </div>
          </div>

          {/* 1. Text Input + Live Character Counter */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="tts-script-input" className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Dialogue Script
              </label>
              <div className="flex items-center gap-2">
                {text.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setText('');
                      setTtsError(null);
                    }}
                    className="text-[11px] font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  >
                    Clear
                  </button>
                )}
                <span
                  className={`font-mono-tabular text-[11px] font-semibold ${
                    isOverCharLimit
                      ? 'text-red-600'
                      : rawLen >= maxTextChars * 0.9
                        ? 'text-amber-600'
                        : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {rawLen} / {maxTextChars}
                </span>
              </div>
            </div>
            <textarea
              id="tts-script-input"
              rows={3}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (ttsError) setTtsError(null);
              }}
              placeholder="उदाहरण: नमस्कार, TALK3D में आपका स्वागत है! Write in Hindi, English, Bengali, Tamil, Telugu, Marathi, Gujarati, or Urdu..."
              className={`mt-1.5 w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:bg-[#131B31] dark:text-white dark:placeholder:text-slate-500 ${
                isOverCharLimit || hasNullChar
                  ? 'border-red-400 focus:border-red-600'
                  : 'border-slate-200 focus:border-slate-900 dark:border-slate-800/80 dark:focus:border-[#8B5CF6]'
              }`}
            />
            {isOverCharLimit && (
              <p className="mt-1 text-[11px] font-semibold text-red-600">
                Script exceeds the {maxTextChars} character backend limit.
              </p>
            )}
          </div>

          {/* 3, 4, 5. Dynamic Language, Gender & Voice Selectors */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800/80 dark:bg-[#0E1528]/70">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Voice &amp; Language Selection
              </span>
              {configStatus.valid && (
                <button
                  type="button"
                  disabled={loadingVoices}
                  onClick={() => void loadBackendConfigAndVoices()}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 disabled:opacity-50 dark:text-slate-300 dark:hover:text-white"
                >
                  <RefreshCw className={`h-3 w-3 ${loadingVoices ? 'animate-spin' : ''}`} />
                  Refresh Voices
                </button>
              )}
            </div>

            {loadingVoices ? (
              <div className="mt-2.5 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <Loader2 className="h-4 w-4 animate-spin text-[#FF4D3D]" />
                <span>Loading supported languages and voices...</span>
              </div>
            ) : voicesError ? (
              <div className="mt-2.5 flex items-start justify-between gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
                <span>{voicesError}</span>
                <button
                  type="button"
                  onClick={() => void loadBackendConfigAndVoices()}
                  className="shrink-0 font-bold underline"
                >
                  Retry
                </button>
              </div>
            ) : (
              <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {/* Language Selector */}
                <div>
                  <label
                    htmlFor="tts-language-select"
                    className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                  >
                    Language
                  </label>
                  <select
                    id="tts-language-select"
                    value={selectedLanguageCode}
                    disabled={languages.length === 0}
                    onChange={(e) => setSelectedLanguageCode(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none disabled:bg-slate-100 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-white dark:focus:border-[#8B5CF6]"
                  >
                    {languages.length === 0 ? (
                      <option value="">No languages loaded</option>
                    ) : (
                      languages.map((lang) => (
                        <option key={lang.languageCode} value={lang.languageCode}>
                          {lang.language} ({lang.languageCode})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                {/* Male / Female Selector (where supported by backend voices) */}
                <div>
                  <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Voice Gender
                  </span>
                  <div className="mt-1 grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800/80 dark:bg-[#131B31]">
                    {(['All', ...availableGenders] as string[]).slice(0, 3).map((g) => {
                      const active = selectedGender === g;
                      return (
                        <button
                          key={g}
                          type="button"
                          disabled={voicesForLanguage.length === 0}
                          onClick={() => setSelectedGender(g)}
                          className={`min-h-[30px] truncate rounded-lg px-1.5 text-[11px] font-bold transition-colors ${
                            active
                              ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#1E293B]'
                          }`}
                        >
                          {g}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Voice Selector */}
                <div>
                  <label
                    htmlFor="tts-voice-select"
                    className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                  >
                    Voice
                  </label>
                  <select
                    id="tts-voice-select"
                    value={selectedVoiceId}
                    disabled={filteredVoices.length === 0}
                    onChange={(e) => setSelectedVoiceId(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none disabled:bg-slate-100 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-white dark:focus:border-[#8B5CF6]"
                  >
                    {filteredVoices.length === 0 ? (
                      <option value="">No matching voices</option>
                    ) : (
                      filteredVoices.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} · {v.gender}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* 6. Backend-Supported Rate, Pitch & Volume Controls */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800/80 dark:bg-[#0E1528]/70">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                <Sliders className="h-3.5 w-3.5 text-slate-600 dark:text-slate-300" />
                <span>Speech Speed, Pitch &amp; Volume</span>
              </div>
              {(rate !== 0 || pitch !== 0 || volume !== 0) && (
                <button
                  type="button"
                  onClick={() => {
                    setRate(0);
                    setPitch(0);
                    setVolume(0);
                  }}
                  className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                >
                  Reset
                </button>
              )}
            </div>

            <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <label htmlFor="tts-rate-slider">Speed (Rate)</label>
                  <span className="font-mono-tabular text-slate-900 dark:text-white">
                    {rate > 0 ? `+${rate}%` : `${rate}%`}
                  </span>
                </div>
                <input
                  id="tts-rate-slider"
                  type="range"
                  min={TTS_RATE_MIN}
                  max={TTS_RATE_MAX}
                  step={1}
                  value={rate}
                  onChange={(e) => setRate(Number(e.target.value))}
                  className="mt-1.5 h-1.5 w-full cursor-pointer accent-slate-900"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <label htmlFor="tts-pitch-slider">Pitch</label>
                  <span className="font-mono-tabular text-slate-900 dark:text-white">
                    {pitch > 0 ? `+${pitch}` : `${pitch}`}
                  </span>
                </div>
                <input
                  id="tts-pitch-slider"
                  type="range"
                  min={TTS_PITCH_MIN}
                  max={TTS_PITCH_MAX}
                  step={1}
                  value={pitch}
                  onChange={(e) => setPitch(Number(e.target.value))}
                  className="mt-1.5 h-1.5 w-full cursor-pointer accent-slate-900"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <label htmlFor="tts-volume-slider">Volume</label>
                  <span className="font-mono-tabular text-slate-900 dark:text-white">
                    {volume > 0 ? `+${volume}%` : `${volume}%`}
                  </span>
                </div>
                <input
                  id="tts-volume-slider"
                  type="range"
                  min={TTS_VOLUME_MIN}
                  max={TTS_VOLUME_MAX}
                  step={1}
                  value={volume}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  className="mt-1.5 h-1.5 w-full cursor-pointer accent-slate-900"
                />
              </div>
            </div>
          </div>

          {/* 7. Generate Speech Button */}
          <button
            type="button"
            disabled={
              isSynthesizing ||
              !configStatus.valid ||
              loadingVoices ||
              !selectedVoiceId ||
              trimmedLen === 0 ||
              isOverCharLimit ||
              hasNullChar
            }
            onClick={() => void handleGenerateSpeech()}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
          >
            {isSynthesizing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Generating Speech MP3...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4 text-[#FF4D3D]" />
                Generate Speech (0 Credits)
              </>
            )}
          </button>

          {/* Error & Status Alerts */}
          {(ttsError || (activeAudioSource === 'tts' && playbackError)) && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{ttsError || playbackError}</span>
            </div>
          )}

          {ttsStatusMsg && !ttsError && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>{ttsStatusMsg}</span>
            </div>
          )}

          {/* 8, 9, 10. Audio Playback, Existing 3D Character Lip-Sync Preview & MP4 Video Export */}
          {hasAudioReady && durationSec > 0 && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800/80 dark:bg-[#0E1528]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                  <Volume2 className="h-4 w-4 text-[#FF4D3D]" />
                  <span>
                    {activeAudioSource === 'tts'
                      ? `3D Lip-Sync Preview · ${selectedCharacter.name}`
                      : `Stage Audio Ready · ${selectedCharacter.name}`}
                  </span>
                </div>
                <span className="font-mono-tabular font-semibold text-slate-600 dark:text-slate-300">
                  {formatSec(playbackTime)} / {formatSec(durationSec)}
                </span>
              </div>

              <input
                type="range"
                min={0}
                max={durationSec}
                step={0.02}
                value={Math.min(playbackTime, durationSec)}
                onChange={(e) => onSeek(Number(e.target.value))}
                aria-label="Generated speech preview timeline"
                className="h-1.5 w-full cursor-pointer accent-[#FF4D3D]"
              />

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={isPlaying ? onPause : onPlay}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#FF4D3D] px-4 text-xs font-bold text-white hover:bg-[#EA3E2E] whitespace-nowrap"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="h-3.5 w-3.5 fill-current" />
                      Pause 3D Preview
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5 fill-current" />
                      Play Audio &amp; 3D Lip-Sync
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onRestart}
                  title="Restart speech preview"
                  aria-label="Restart speech preview"
                  className="flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#1E293B]"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  disabled={isExporting || !hasEnoughVideoCredits}
                  onClick={onExportVideo}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 whitespace-nowrap dark:bg-[#7C3AED] dark:hover:bg-[#6D28D9]"
                >
                  {isExporting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Exporting ({exportProgress}%)
                    </>
                  ) : (
                    <>
                      <Film className="h-3.5 w-3.5" />
                      Export MP4 ({videoCreditCost} cr)
                    </>
                  )}
                </button>

                {exportedVideoUrl && !isExporting && (
                  <button
                    type="button"
                    onClick={onDownloadVideo}
                    className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap dark:bg-emerald-500/10 dark:text-emerald-200 dark:hover:bg-emerald-500/20"
                  >
                    Download {exportedExtension.toUpperCase()}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
