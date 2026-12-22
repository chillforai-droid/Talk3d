import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Sparkles,
  Upload,
  Check,
  Loader2,
  Trash2,
  Box,
  Play,
  Square,
  Download,
  Sliders,
  X,
  User,
  Cat,
  Wand2,
  AlertCircle,
  Mic,
  Lock,
  Crown,
} from 'lucide-react';
import type {
  ActionType,
  AnimalArchetype,
  CharacterConfig,
  CreditWalletState,
  CustomBeardStyle,
  CustomCharacterGender,
  CustomFaceShape,
  CustomHairPreset,
  CustomOutfitType,
  CustomRigModel,
  ImageTo3DRigMode,
  ReactionType,
  VisemeFrame,
  VisemeName,
} from '../types/talk3d';
import {
  ACTION_PRESETS,
  ANIMAL_ARCHETYPES,
  customRigToCharacterConfig,
  getBackgroundById,
  getCustomRigSubjectKind,
  isSubscriptionActive,
  REACTION_PRESETS,
  REAL_OUTFIT_PRESETS,
} from '../config/appConfig';
import {
  convertImageToRigged3DModel,
  extractCutoutFromOriginal,
  preloadCutoutImage,
} from '../engine/imageTo3dAnalyzer';
import { exportCharacterToGlb } from '../engine/gltfCharacterAdapter';
import { invalidateCharacterSnapshot } from '../engine/thumbnailRenderer';
import { TalkingStage3D } from './TalkingStage3D';
import {
  BillingApiError,
  buildIdempotencyKey,
  commitCredits,
  releaseCredits,
  reserveCredits,
} from '../services/billingService';
import { InsufficientCreditsNotice } from './CreditWallet';

interface ImageTo3DWorkspaceProps {
  customModels: CustomRigModel[];
  initialModel?: CustomRigModel | null;
  targetSlotLabel?: string;
  wallet?: CreditWalletState | null;
  onWalletUpdated?: (wallet: CreditWalletState) => void;
  onOpenPlans?: () => void;
  onSaveModel: (model: CustomRigModel) => Promise<void> | void;
  onUseModelInStudio: (char: CharacterConfig) => void;
  onDeleteModel?: (modelId: string) => void;
  onClose?: () => void;
  isModal?: boolean;
}

/** Generates a realistic looping speech viseme timeline for instant "Test Talk" preview */
function buildDemoSpeechVisemes(): VisemeFrame[] {
  const frames: VisemeFrame[] = [];
  const fps = 30;
  const totalSec = 12;
  const sequence: VisemeName[] = ['AA', 'IH', 'OH', 'EE', 'OU', 'MBP', 'AA', 'FV', 'OH', 'rest'];
  for (let i = 0; i <= totalSec * fps; i++) {
    const timeSec = i / fps;
    const stepIdx = Math.floor(timeSec * 4.8) % sequence.length;
    const viseme = sequence[stepIdx];
    const pulse = 0.45 + 0.45 * Math.abs(Math.sin(timeSec * 8.4));
    const isPause = viseme === 'rest';
    frames.push({
      timeSec,
      energy: isPause ? 0.04 : pulse,
      viseme,
      isSpeech: !isPause,
      onsetStrength: i % 6 === 0 && !isPause ? 0.65 : 0.1,
      weights: {
        rest: isPause ? 1 : 0.1,
        AA: viseme === 'AA' ? pulse : 0,
        EE: viseme === 'EE' ? pulse : 0,
        IH: viseme === 'IH' ? pulse : 0,
        OH: viseme === 'OH' ? pulse : 0,
        OU: viseme === 'OU' ? pulse : 0,
        FV: viseme === 'FV' ? pulse : 0,
        MBP: viseme === 'MBP' ? pulse : 0,
      },
    });
  }
  return frames;
}

export const ImageTo3DWorkspace: React.FC<ImageTo3DWorkspaceProps> = ({
  customModels,
  initialModel = null,
  targetSlotLabel,
  wallet = null,
  onWalletUpdated,
  onOpenPlans,
  onSaveModel,
  onUseModelInStudio,
  onDeleteModel,
  onClose,
  isModal = false,
}) => {
  const [draft, setDraft] = useState<CustomRigModel | null>(initialModel ?? customModels[0] ?? null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStage, setProcessingStage] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Live 3D Rig Test Stage Controls
  const [previewAction, setPreviewAction] = useState<ActionType>('walk');
  const [previewReaction, setPreviewReaction] = useState<ReactionType>(
    draft?.traits.defaultReaction ?? 'funny'
  );
  const [isTestingTalk, setIsTestingTalk] = useState(false);
  const talkStartRef = useRef<number>(0);
  const rigRootRef = useRef<THREE.Group | null>(null);
  const [isExportingGlb, setIsExportingGlb] = useState(false);

  const demoVisemes = useMemo(() => buildDemoSpeechVisemes(), []);
  const previewBg = useMemo(() => getBackgroundById('cartoon-studio'), []);

  // Keep preview cutout decoded cleanly whenever draft changes
  useEffect(() => {
    if (draft?.cutoutImageDataUrl) {
      void preloadCutoutImage(draft.cutoutImageDataUrl).catch(() => {});
    }
    if (draft?.faceCropDataUrl) {
      void preloadCutoutImage(draft.faceCropDataUrl).catch(() => {});
    }
  }, [draft?.cutoutImageDataUrl, draft?.faceCropDataUrl]);

  const previewChar: CharacterConfig | null = useMemo(() => {
    if (!draft) return null;
    // Keyed softly via new object reference when visual traits adjust
    return customRigToCharacterConfig(draft);
  }, [draft]);

  const isSubscribed = isSubscriptionActive(wallet);
  const imageTo3dCost = wallet?.costs?.imageTo3d ?? 20;
  const hasEnoughCredits = !wallet || wallet.availableCredits >= imageTo3dCost;
  const canGenerate = isSubscribed && hasEnoughCredits;

  const handleImageFile = async (file: File) => {
    if (!isSubscribed) {
      setErrorMsg('Subscription required for Photo-to-3D conversion.');
      onOpenPlans?.();
      return;
    }
    if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp)$/i.test(file.name)) {
      setErrorMsg('Please upload a PNG, JPG, or WEBP image.');
      return;
    }
    if (isProcessing) return;

    setErrorMsg(null);
    setNoticeMsg(null);
    setIsProcessing(true);
    setProcessingStage('Reserving 20 credits...');

    let reservedJobId: string | null = null;
    try {
      const idempotencyKey = buildIdempotencyKey('img3d');
      const reservation = await reserveCredits('image_to_3d', idempotencyKey, {
        fileName: file.name.slice(0, 64),
      });
      reservedJobId = reservation.job.jobId;
      onWalletUpdated?.(reservation.wallet);

      setProcessingStage('Detecting subject type, face, outfit & building 3D rig...');
      const result = await convertImageToRigged3DModel(file, {
        preferredMode: 'photo-3d',
        removeBackground: draft?.bgRemovalEnabled ?? true,
        bgTolerance: draft?.bgTolerance ?? 30,
      });
      await preloadCutoutImage(result.model.cutoutImageDataUrl);
      if (result.model.faceCropDataUrl) {
        await preloadCutoutImage(result.model.faceCropDataUrl);
      }

      const committed = await commitCredits(reservedJobId);
      onWalletUpdated?.(committed.wallet);
      reservedJobId = null;

      setDraft(result.model);
      setPreviewReaction(result.model.traits.defaultReaction);
      setPreviewAction('stand');
      setIsTestingTalk(true);
      talkStartRef.current = performance.now();
      if (result.notice) {
        setNoticeMsg(result.notice);
      }
      await onSaveModel(result.model);
    } catch (err) {
      if (reservedJobId) {
        try {
          const released = await releaseCredits(reservedJobId, 'conversion_failed');
          onWalletUpdated?.(released.wallet);
        } catch {
          // Best-effort client release
        }
      }
      if (err instanceof BillingApiError && err.wallet) {
        onWalletUpdated?.(err.wallet);
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to convert image to 3D rig.');
    } finally {
      setIsProcessing(false);
      setProcessingStage('');
    }
  };

  const updateDraftRig = (updater: (prev: CustomRigModel) => CustomRigModel) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      invalidateCharacterSnapshot(next.id);
      return next;
    });
  };

  const handleBgCutoutChange = async (enabled: boolean, tolerance: number) => {
    if (!draft) return;
    updateDraftRig((p) => ({ ...p, bgRemovalEnabled: enabled, bgTolerance: tolerance }));
    try {
      const { cutoutDataUrl, detectedSubjectBox } = await extractCutoutFromOriginal(
        draft.originalImageDataUrl,
        enabled,
        tolerance
      );
      await preloadCutoutImage(cutoutDataUrl);
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              bgRemovalEnabled: enabled,
              bgTolerance: tolerance,
              cutoutImageDataUrl: cutoutDataUrl,
              subjectBox: detectedSubjectBox,
            }
          : prev
      );
    } catch {
      // Ignore re-cut error
    }
  };

  const handleSaveAndUse = async () => {
    if (!draft) return;
    invalidateCharacterSnapshot(draft.id);
    await onSaveModel(draft);
    const charConfig = customRigToCharacterConfig(draft);
    onUseModelInStudio(charConfig);
  };

  const handleDownloadGlb = async () => {
    if (!isSubscribed) {
      setErrorMsg('Active subscription required to download .GLB 3D model.');
      onOpenPlans?.();
      return;
    }
    if (!rigRootRef.current || !draft || isExportingGlb) return;
    setIsExportingGlb(true);
    try {
      const blob = await exportCharacterToGlb(rigRootRef.current);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${draft.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'custom-3d-rig'}.glb`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not export .GLB model.');
    } finally {
      setIsExportingGlb(false);
    }
  };

  const toggleTestTalk = () => {
    if (!isTestingTalk) {
      talkStartRef.current = performance.now();
      setIsTestingTalk(true);
    } else {
      setIsTestingTalk(false);
    }
  };

  const content = (
    <div
      className={`flex flex-col ${
        isModal ? 'max-h-[92vh] w-full max-w-6xl overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl dark:bg-[#131B31]' : 'mx-auto w-full max-w-7xl px-3 pt-5 pb-24 sm:px-6 lg:px-8'
      }`}
    >
      {/* Top Bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 ${
          isModal ? 'border-b border-slate-200 px-5 py-4 dark:border-slate-800/80' : 'mb-6 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#131B31]'
        }`}
      >
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF4D3D] px-2.5 py-1 text-[11px] font-extrabold text-white">
              <Wand2 className="h-3.5 w-3.5" />
              IMAGE TO 3D AUTO-RIG
            </span>
            {targetSlotLabel && (
              <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white dark:bg-[#7C3AED]">
                {targetSlotLabel}
              </span>
            )}
          </div>
          <h1 className="mt-1.5 text-lg font-extrabold tracking-tight text-slate-900 sm:text-2xl dark:text-white">
            Photo से Animated 3D Model बनाएं (Auto-Rigging)
          </h1>
          <p className="text-xs text-slate-600 sm:text-sm dark:text-slate-300">
            Upload any photo, cartoon, or animal image — convert into a rigged 3D character that can Walk, Run, Dance, Jump &amp; Lip-Sync Talk!
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Uses instant browser-based parametric reconstruction matching the TALK3D stylized PBR look (skin, hair, outfit &amp; eyes matched to your photo) with live lip-sync and .GLB export — no external GPU server required.
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Image to 3D converter"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-300 dark:hover:bg-[#1E293B] dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Main Responsive Workspace */}
      <div className={`grid grid-cols-1 gap-6 lg:grid-cols-12 ${isModal ? 'overflow-y-auto p-5' : ''}`}>
        {/* LEFT COLUMN: Upload, Cutout + Rig Joint Visualizer + Sliders */}
        <div className="space-y-4 lg:col-span-5">
          {/* Credit Cost & Balance Strip */}
          {wallet && (
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs dark:border-slate-800/80 dark:bg-[#131B31]">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Conversion cost: <strong className="font-mono-tabular">{imageTo3dCost} credits</strong>
              </span>
              <span className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                Balance: {wallet.availableCredits} cr
              </span>
            </div>
          )}

          {!isSubscribed && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
              <div className="flex items-start gap-2.5">
                <Crown className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div className="flex-1">
                  <p className="font-extrabold">Creator Subscription Required for Photo → 3D</p>
                  <p className="mt-1 text-[11px] text-amber-900 dark:text-amber-200">
                    Activate Monthly (₹299) or Yearly (₹2,999) subscription to turn your photos
                    into rigged 3D avatars, apply 10 real outfits, and export HD videos.
                  </p>
                  {onOpenPlans && (
                    <button
                      type="button"
                      onClick={onOpenPlans}
                      className="mt-2.5 inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#FF4D3D] px-3.5 text-xs font-bold text-white hover:bg-[#EA3E2E]"
                    >
                      Unlock Subscription Plans
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {isSubscribed && !hasEnoughCredits && wallet && onOpenPlans && (
            <InsufficientCreditsNotice
              availableCredits={wallet.availableCredits}
              requiredCredits={imageTo3dCost}
              resetDescription={wallet.resetDescription}
              onUpgrade={onOpenPlans}
            />
          )}

          {/* Upload Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void handleImageFile(f);
            }}
            className={`rounded-2xl border-2 border-dashed p-4 text-center transition-colors ${
              !canGenerate
                ? 'border-slate-200 bg-slate-100 opacity-85 dark:border-slate-800/80 dark:bg-[#18223D]'
                : isDragging
                  ? 'border-[#FF4D3D] bg-[#FF4D3D]/5'
                  : 'border-slate-300 bg-slate-50 hover:border-slate-400 dark:border-slate-700 dark:bg-[#0E1528]'
            }`}
          >
            <label
              className={`flex flex-col items-center gap-2 py-2 ${
                canGenerate ? 'cursor-pointer' : 'cursor-pointer'
              }`}
            >
              {isProcessing ? (
                <Loader2 className="h-8 w-8 animate-spin text-[#FF4D3D]" />
              ) : !isSubscribed ? (
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:text-amber-300">
                  <Lock className="h-6 w-6" />
                </div>
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FF4D3D]/10 text-[#FF4D3D]">
                  <Upload className="h-6 w-6" />
                </div>
              )}
              <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                {isProcessing
                  ? processingStage
                  : !isSubscribed
                    ? 'Subscription Required for Photo → 3D'
                    : hasEnoughCredits
                      ? 'Upload Photo / Character Image'
                      : 'Not Enough Credits for New 3D Conversion'}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                PNG, JPG, WEBP · Photo, Cartoon, Animal या Mascot अपलोड करें (20 credits)
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={isProcessing || !hasEnoughCredits}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void handleImageFile(f);
                }}
                className="hidden"
              />
            </label>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {noticeMsg && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              {noticeMsg}
            </div>
          )}

          {/* Uploaded Photo Joint Overlay + Rig Tune Controls */}
          {draft && (
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800/80 dark:bg-[#131B31]">
              {/* Visual Cutout + Detected Head/Jaw Joint Box */}
              <div className="flex items-start gap-4">
                <div
                  className="relative h-32 w-28 shrink-0 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800/80"
                  style={{
                    backgroundImage:
                      'linear-gradient(45deg, #E2E8F0 25%, transparent 25%), linear-gradient(-45deg, #E2E8F0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #E2E8F0 75%), linear-gradient(-45deg, transparent 75%, #E2E8F0 75%)',
                    backgroundSize: '14px 14px',
                    backgroundPosition: '0 0, 0 7px, 7px -7px, -7px 0',
                  }}
                >
                  <img
                    src={draft.cutoutImageDataUrl}
                    alt={draft.name}
                    className="h-full w-full object-contain"
                  />
                  {/* Live Head & Jaw Split Visual Indicator */}
                  <div
                    className="pointer-events-none absolute border-2 border-emerald-500/80"
                    style={{
                      left: `${draft.headBox.x * 100}%`,
                      top: `${draft.headBox.y * 100}%`,
                      width: `${draft.headBox.w * 100}%`,
                      height: `${draft.headBox.h * 100}%`,
                    }}
                  >
                    <div
                      className="absolute right-0 left-0 border-t-2 border-dashed border-[#FF4D3D]"
                      style={{ top: `${draft.mouthSplitY * 100}%` }}
                    />
                  </div>
                </div>

                <div className="min-w-0 flex-1 space-y-2">
                  <label className="block">
                    <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">Model Name · नाम</span>
                    <input
                      type="text"
                      value={draft.name}
                      maxLength={32}
                      onChange={(e) =>
                        updateDraftRig((p) => ({ ...p, name: e.target.value }))
                      }
                      className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-200 px-3 text-xs font-bold text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-800/80 dark:text-white dark:focus:border-[#8B5CF6]"
                    />
                  </label>

                  {/* Mode Switch: Photo Face Match / 3D Sculpted / Original Photo Cutout */}
                  <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-800/80 dark:bg-[#0E1528]">
                    <button
                      type="button"
                      onClick={() =>
                        updateDraftRig((p) => ({
                          ...p,
                          mode: 'photo-3d',
                          traits: { ...p.traits, useOriginalCutout: false },
                        }))
                      }
                      className={`rounded-lg px-1.5 py-1.5 text-[10px] font-bold transition-colors ${
                        draft.mode === 'photo-3d' && !draft.traits.useOriginalCutout && getCustomRigSubjectKind(draft) === 'human'
                          ? 'bg-[#FF4D3D] text-white'
                          : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#18223D] dark:hover:text-white'
                      }`}
                    >
                      Photo Face
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraftRig((p) => ({
                          ...p,
                          mode: 'stylized-3d',
                          traits: { ...p.traits, useOriginalCutout: false },
                        }))
                      }
                      className={`rounded-lg px-1.5 py-1.5 text-[10px] font-bold transition-colors ${
                        draft.mode === 'stylized-3d' && !draft.traits.useOriginalCutout
                          ? 'bg-[#FF4D3D] text-white'
                          : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#18223D] dark:hover:text-white'
                      }`}
                    >
                      3D Sculpted
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraftRig((p) => ({
                          ...p,
                          mode: 'photo-3d',
                          traits: {
                            ...p.traits,
                            useOriginalCutout: true,
                            subjectKind: getCustomRigSubjectKind(p) === 'human' ? 'object' : getCustomRigSubjectKind(p),
                          },
                        }))
                      }
                      className={`rounded-lg px-1.5 py-1.5 text-[10px] font-bold transition-colors ${
                        draft.traits.useOriginalCutout || getCustomRigSubjectKind(draft) === 'object'
                          ? 'bg-[#FF4D3D] text-white'
                          : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#18223D] dark:hover:text-white'
                      }`}
                    >
                      Exact Cutout
                    </button>
                  </div>
                </div>
              </div>

              {/* Fine-Tune Sliders */}
              <div className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
                  <Sliders className="h-3.5 w-3.5 text-[#FF4D3D]" />
                  <span>Auto-Rig Joint Tuning · जॉइंट एडजस्ट करें</span>
                </div>

                <label className="block">
                  <div className="flex justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    <span>Mouth Joint (Lip-Sync Split) · मुँह की लाइन</span>
                    <span className="font-mono-tabular">{Math.round(draft.mouthSplitY * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.45}
                    max={0.88}
                    step={0.01}
                    value={draft.mouthSplitY}
                    onChange={(e) =>
                      updateDraftRig((p) => ({ ...p, mouthSplitY: Number(e.target.value) }))
                    }
                    className="mt-1 w-full accent-[#FF4D3D]"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <div className="flex justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      <span>Head Size · सिर</span>
                      <span className="font-mono-tabular">{draft.proportions.headScale.toFixed(2)}x</span>
                    </div>
                    <input
                      type="range"
                      min={0.75}
                      max={1.38}
                      step={0.02}
                      value={draft.proportions.headScale}
                      onChange={(e) =>
                        updateDraftRig((p) => ({
                          ...p,
                          proportions: { ...p.proportions, headScale: Number(e.target.value) },
                        }))
                      }
                      className="mt-1 w-full accent-slate-900"
                    />
                  </label>

                  <label className="block">
                    <div className="flex justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      <span>Body Width · शरीर</span>
                      <span className="font-mono-tabular">{draft.proportions.torsoWidth.toFixed(2)}x</span>
                    </div>
                    <input
                      type="range"
                      min={0.78}
                      max={1.32}
                      step={0.02}
                      value={draft.proportions.torsoWidth}
                      onChange={(e) =>
                        updateDraftRig((p) => ({
                          ...p,
                          proportions: { ...p.proportions, torsoWidth: Number(e.target.value) },
                        }))
                      }
                      className="mt-1 w-full accent-slate-900"
                    />
                  </label>
                </div>

                {/* Background Removal & Tolerance */}
                <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-[#0E1528]">
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                      <input
                        type="checkbox"
                        checked={draft.bgRemovalEnabled}
                        onChange={(e) =>
                          void handleBgCutoutChange(e.target.checked, draft.bgTolerance)
                        }
                        className="h-4 w-4 rounded accent-[#FF4D3D]"
                      />
                      Auto Remove Photo Background
                    </label>
                    {draft.bgRemovalEnabled && (
                      <span className="font-mono-tabular text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Tol: {draft.bgTolerance}
                      </span>
                    )}
                  </div>
                  {draft.bgRemovalEnabled && (
                    <input
                      type="range"
                      min={10}
                      max={75}
                      step={2}
                      value={draft.bgTolerance}
                      onChange={(e) =>
                        void handleBgCutoutChange(true, Number(e.target.value))
                      }
                      className="mt-2 w-full accent-[#FF4D3D]"
                    />
                  )}
                </div>

                {/* Species & Female / Male Model Switch */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateDraftRig((p) => ({
                        ...p,
                        species: 'human',
                        mode: 'photo-3d',
                        traits: { ...p.traits, subjectKind: 'human', useOriginalCutout: false },
                      }))
                    }
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
                      getCustomRigSubjectKind(draft) === 'human' && !draft.traits.useOriginalCutout
                        ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                        : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200'
                    }`}
                  >
                    <User className="h-3.5 w-3.5" />
                    Human
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateDraftRig((p) => ({
                        ...p,
                        species: 'animal',
                        mode: 'stylized-3d',
                        traits: {
                          ...p.traits,
                          subjectKind: 'animal',
                          useOriginalCutout: false,
                          animalArchetype: p.traits.animalArchetype ?? 'dog',
                        },
                      }))
                    }
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
                      getCustomRigSubjectKind(draft) === 'animal' && !draft.traits.useOriginalCutout
                        ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                        : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200'
                    }`}
                  >
                    <Cat className="h-3.5 w-3.5" />
                    3D Animal
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateDraftRig((p) => ({
                        ...p,
                        species: 'animal',
                        mode: 'photo-3d',
                        traits: { ...p.traits, subjectKind: 'object', useOriginalCutout: true },
                      }))
                    }
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
                      getCustomRigSubjectKind(draft) === 'object' || draft.traits.useOriginalCutout
                        ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                        : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200'
                    }`}
                  >
                    <Box className="h-3.5 w-3.5" />
                    Original Photo
                  </button>
                  {getCustomRigSubjectKind(draft) === 'animal' && !draft.traits.useOriginalCutout && (
                    <select
                      aria-label="Choose 3D Animal Type"
                      value={draft.traits.animalArchetype ?? 'dog'}
                      onChange={(e) =>
                        updateDraftRig((p) => ({
                          ...p,
                          species: 'animal',
                          traits: {
                            ...p.traits,
                            subjectKind: 'animal',
                            animalArchetype: e.target.value as AnimalArchetype,
                          },
                        }))
                      }
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100"
                    >
                      {Array.from(ANIMAL_ARCHETYPES).map((anim) => (
                        <option key={anim} value={anim}>
                          {anim.charAt(0).toUpperCase() + anim.slice(1)}
                        </option>
                      ))}
                    </select>
                  )}
                  {getCustomRigSubjectKind(draft) === 'human' && !draft.traits.useOriginalCutout && (() => {
                    const effectiveGender: CustomCharacterGender =
                      draft.traits.gender ??
                      (draft.traits.hairPreset === 'long_wavy' ||
                      draft.traits.hairPreset === 'long_straight' ||
                      draft.traits.hairPreset === 'bob' ||
                      draft.traits.hairPreset === 'bun' ||
                      draft.traits.hairPreset === 'ponytail' ||
                      draft.traits.outfitType === 'dress'
                        ? 'female'
                        : 'male');
                    return (
                      <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800/80 dark:bg-[#18223D]">
                        {(['female', 'male'] as CustomCharacterGender[]).map((g) => (
                          <button
                            key={g}
                            type="button"
                            onClick={() =>
                              updateDraftRig((p) => {
                                const isSwitchingFemale = g === 'female';
                                const currHair = p.traits.hairPreset ?? 'short_side_part';
                                const nextHair: CustomHairPreset = isSwitchingFemale
                                  ? currHair === 'short_side_part' || currHair === 'quiff' || currHair === 'buzz'
                                    ? 'long_wavy'
                                    : currHair
                                  : currHair === 'long_wavy' || currHair === 'long_straight' || currHair === 'bob' || currHair === 'ponytail'
                                    ? 'short_side_part'
                                    : currHair;
                                const nextHairStyle: typeof p.traits.hairStyle =
                                  nextHair === 'bun'
                                    ? 'bun'
                                    : nextHair === 'long_wavy' || nextHair === 'long_straight' || nextHair === 'bob' || nextHair === 'ponytail'
                                      ? 'long'
                                      : nextHair === 'quiff'
                                        ? 'spiky'
                                        : nextHair === 'bald'
                                          ? 'bald'
                                          : 'short';
                                const nextOutfit: CustomOutfitType =
                                  !isSwitchingFemale && p.traits.outfitType === 'dress'
                                    ? 'tshirt'
                                    : p.traits.outfitType ?? 'tshirt';
                                return {
                                  ...p,
                                  proportions: {
                                    ...p.proportions,
                                    torsoWidth: isSwitchingFemale
                                      ? Math.min(p.proportions.torsoWidth, 0.92)
                                      : Math.max(p.proportions.torsoWidth, 1.0),
                                  },
                                  palette: {
                                    ...p.palette,
                                    lipColor: isSwitchingFemale ? '#D95B72' : '#C4686B',
                                  },
                                  traits: {
                                    ...p.traits,
                                    gender: g,
                                    hairPreset: nextHair,
                                    hairStyle: nextHairStyle,
                                    outfitType: nextOutfit,
                                    beardStyle: isSwitchingFemale ? 'none' : p.traits.beardStyle,
                                    hasBeard: isSwitchingFemale ? false : p.traits.hasBeard,
                                    hasMoustache: isSwitchingFemale ? false : p.traits.hasMoustache,
                                    jawSquareness: isSwitchingFemale ? 0.22 : 0.42,
                                    browThickness: isSwitchingFemale ? 0.78 : 1.0,
                                    lipFullness: isSwitchingFemale ? 1.12 : 0.96,
                                  },
                                };
                              })
                            }
                            className={`rounded-md px-2.5 py-1 text-xs font-bold transition-colors ${
                              effectiveGender === g
                                ? 'bg-[#FF4D3D] text-white shadow-xs'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                            }`}
                          >
                            {g === 'female' ? 'Female · महिला' : 'Male · पुरुष'}
                          </button>
                        ))}
                      </div>
                    );
                  })()}
                  <button
                    type="button"
                    onClick={() =>
                      updateDraftRig((p) => ({
                        ...p,
                        traits: { ...p.traits, hasGlasses: !p.traits.hasGlasses },
                      }))
                    }
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                      draft.traits.hasGlasses
                        ? 'bg-amber-500 text-white'
                        : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200'
                    }`}
                  >
                    {draft.traits.hasGlasses ? '✓ 3D Glasses' : '+ Glasses'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateDraftRig((p) => ({
                        ...p,
                        traits: {
                          ...p.traits,
                          headwear: p.traits.headwear === 'cap' ? 'none' : 'cap',
                        },
                      }))
                    }
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                      draft.traits.headwear === 'cap'
                        ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                        : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200'
                    }`}
                  >
                    {draft.traits.headwear === 'cap' ? '✓ 3D Cap' : '+ Cap'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateDraftRig((p) => ({
                        ...p,
                        traits: {
                          ...p.traits,
                          sleeveStyle: p.traits.sleeveStyle === 'long' ? 'short' : 'long',
                        },
                      }))
                    }
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]"
                  >
                    Sleeves: {draft.traits.sleeveStyle === 'long' ? 'Full' : 'Half'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const order: CustomOutfitType[] = [
                        'tshirt',
                        'dress',
                        'kurta',
                        'shirt',
                        'hoodie',
                        'jacket',
                        'suit',
                      ];
                      updateDraftRig((p) => {
                        const curr = p.traits.outfitType ?? 'tshirt';
                        const nextOutfit = order[(order.indexOf(curr) + 1) % order.length];
                        return {
                          ...p,
                          traits: { ...p.traits, outfitType: nextOutfit },
                        };
                      });
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]"
                  >
                    Outfit: {(draft.traits.outfitType ?? 'tshirt').replace(/_/g, ' ')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const order: CustomHairPreset[] = [
                        'short_side_part',
                        'quiff',
                        'curly',
                        'long_wavy',
                        'long_straight',
                        'bob',
                        'bun',
                        'ponytail',
                        'buzz',
                        'bald',
                      ];
                      updateDraftRig((p) => {
                        const curr = p.traits.hairPreset ?? 'short_side_part';
                        const nextPreset = order[(order.indexOf(curr) + 1) % order.length];
                        const nextHairStyle =
                          nextPreset === 'bun'
                            ? 'bun'
                            : nextPreset === 'long_wavy' ||
                                nextPreset === 'long_straight' ||
                                nextPreset === 'bob' ||
                                nextPreset === 'ponytail'
                              ? 'long'
                              : nextPreset === 'quiff'
                                ? 'spiky'
                                : nextPreset === 'bald'
                                  ? 'bald'
                                  : 'short';
                        return {
                          ...p,
                          traits: { ...p.traits, hairPreset: nextPreset, hairStyle: nextHairStyle },
                        };
                      });
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]"
                  >
                    Hair: {(draft.traits.hairPreset ?? 'short_side_part').replace(/_/g, ' ')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const order: CustomBeardStyle[] = [
                        'none',
                        'stubble',
                        'short_beard',
                        'full_beard',
                        'goatee',
                      ];
                      updateDraftRig((p) => {
                        const curr = p.traits.beardStyle ?? (p.traits.hasBeard ? 'short_beard' : 'none');
                        const nextBeard = order[(order.indexOf(curr) + 1) % order.length];
                        return {
                          ...p,
                          traits: {
                            ...p.traits,
                            beardStyle: nextBeard,
                            hasBeard: nextBeard !== 'none',
                            hasMoustache: nextBeard !== 'none',
                          },
                        };
                      });
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                      (draft.traits.beardStyle ?? 'none') !== 'none'
                        ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                        : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200'
                    }`}
                  >
                    Beard: {(draft.traits.beardStyle ?? 'none').replace(/_/g, ' ')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const order: CustomFaceShape[] = ['oval', 'round', 'square', 'heart', 'long'];
                      updateDraftRig((p) => {
                        const curr = p.traits.faceShape ?? 'oval';
                        const nextFace = order[(order.indexOf(curr) + 1) % order.length];
                        return {
                          ...p,
                          traits: {
                            ...p.traits,
                            faceShape: nextFace,
                            jawSquareness: nextFace === 'square' ? 0.78 : nextFace === 'heart' ? 0.2 : 0.35,
                          },
                        };
                      });
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]"
                  >
                    Face: {draft.traits.faceShape ?? 'oval'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateDraftRig((p) => ({
                        ...p,
                        traits: {
                          ...p.traits,
                          outfitPattern:
                            p.traits.outfitPattern === 'horizontal_stripes'
                              ? 'solid'
                              : 'horizontal_stripes',
                        },
                      }))
                    }
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                      draft.traits.outfitPattern === 'horizontal_stripes'
                        ? 'bg-[#FF4D3D] text-white'
                        : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200'
                    }`}
                  >
                    {draft.traits.outfitPattern === 'horizontal_stripes'
                      ? '✓ Striped Outfit'
                      : 'Pattern: Solid'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Previously Saved Custom Image-to-3D Models */}
          {customModels.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800/80 dark:bg-[#131B31]">
              <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                Your Converted 3D Models ({customModels.length})
              </p>
              <div className="mt-2.5 flex gap-2 overflow-x-auto pb-1 scrollbar-none">
                {customModels.map((m) => {
                  const active = draft?.id === m.id;
                  return (
                    <div
                      key={m.id}
                      className={`group relative flex shrink-0 items-center gap-2 rounded-xl border p-1.5 pr-2.5 transition-colors ${
                        active
                          ? 'border-[#FF4D3D] bg-[#FF4D3D]/5'
                          : 'border-slate-200 bg-slate-50 hover:bg-white dark:border-slate-800/80 dark:bg-[#0E1528] dark:hover:bg-[#18223D]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setDraft(m);
                          setPreviewReaction(m.traits.defaultReaction);
                        }}
                        className="flex items-center gap-2 text-left"
                      >
                        <img
                          src={m.cutoutImageDataUrl}
                          alt={m.name}
                          className="h-9 w-9 rounded-lg bg-white object-contain dark:bg-[#131B31]"
                        />
                        <div>
                          <p className="max-w-[90px] truncate text-xs font-bold text-slate-900 dark:text-white">
                            {m.name}
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400">{m.mode}</p>
                        </div>
                      </button>
                      {onDeleteModel && (
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteModel(m.id);
                            if (draft?.id === m.id) {
                              setDraft(customModels.find((x) => x.id !== m.id) ?? null);
                            }
                          }}
                          title="Delete custom model"
                          className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/15 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Live Interactive 3D Rig Stage + Animation & Talk Tester */}
        <div className="space-y-4 lg:col-span-7">
          {previewChar ? (
            <>
              <TalkingStage3D
                character={previewChar}
                reaction={previewReaction}
                action={previewAction}
                background={previewBg}
                aspectRatio="1:1"
                isPlaying={isTestingTalk}
                visemeTimeline={isTestingTalk ? demoVisemes : []}
                getPlaybackTimeSec={() => ((performance.now() - talkStartRef.current) / 1000) % 12}
                onRigReady={(r) => {
                  rigRootRef.current = r;
                }}
              />

              {/* Instant Test Controls: Walk, Run, Dance, Jump, Sit, Wave & Lip-Sync Talk */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800/80 dark:bg-[#131B31]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                    Test Rig Animations · एनीमेशन टेस्ट करें
                  </p>
                  <button
                    type="button"
                    onClick={toggleTestTalk}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition-colors ${
                      isTestingTalk
                        ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                        : 'bg-[#FF4D3D] text-white hover:bg-[#EA3E2E]'
                    }`}
                  >
                    {isTestingTalk ? (
                      <>
                        <Square className="h-3.5 w-3.5" />
                        Stop Talking Test
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" />
                        Test Lip-Sync Talk · बोलना टेस्ट
                      </>
                    )}
                  </button>
                </div>

                    <div className="flex flex-wrap gap-1.5">
                      {ACTION_PRESETS.filter((a) => !a.requiresSubscription || isSubscribed).map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => setPreviewAction(a.id)}
                          className={`min-h-[36px] rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                            previewAction === a.id
                              ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                              : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800/80 dark:bg-[#0E1528] dark:text-slate-200 dark:hover:bg-[#1E293B]'
                          }`}
                        >
                          {a.label} · {a.hindiLabel}
                        </button>
                      ))}
                    </div>

                    {draft && getCustomRigSubjectKind(draft) === 'human' && !draft.traits.useOriginalCutout && (
                      <div className="mt-3 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                        <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                          Try 10 Real 3D Outfits · असली 3D कपड़े पहनाकर देखें
                        </p>
                        <div className="mt-1.5 flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                          {REAL_OUTFIT_PRESETS.map((o) => (
                            <button
                              key={o.id}
                              type="button"
                              onClick={() => {
                                if (o.requiresSubscription && !isSubscribed) {
                                  onOpenPlans?.();
                                  return;
                                }
                                updateDraftRig((p) => ({
                                  ...p,
                                  realOutfitId: o.id,
                                  palette:
                                    o.id !== 'default'
                                      ? {
                                          ...p.palette,
                                          outfitColor: o.primaryColor,
                                          outfitAccent: o.secondaryColor,
                                        }
                                      : p.palette,
                                }));
                              }}
                              className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${
                                (draft.realOutfitId ?? 'default') === o.id
                                  ? 'bg-slate-900 text-white dark:bg-[#7C3AED]'
                                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]'
                              }`}
                            >
                              {o.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                {/* Expressive Reactions */}
                <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                  {REACTION_PRESETS.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setPreviewReaction(r.id)}
                      className={`min-h-[34px] shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                        previewReaction === r.id
                          ? 'bg-[#FF4D3D] text-white'
                          : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-300 dark:hover:bg-[#18223D]'
                      }`}
                    >
                      {r.label} · {r.hindiLabel}
                    </button>
                  ))}
                </div>

                {/* Primary Save & Launch Actions */}
                <div className="mt-4 flex flex-col gap-2.5 border-t border-slate-100 pt-4 sm:flex-row dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => void handleSaveAndUse()}
                    className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#FF4D3D] px-5 text-sm font-extrabold text-white shadow-sm transition-colors hover:bg-[#EA3E2E]"
                  >
                    <Mic className="h-4 w-4" />
                    <span>
                      {targetSlotLabel
                        ? `Apply as ${targetSlotLabel}`
                        : 'Save & Animate in Studio · स्टूडियो में खोलें'}
                    </span>
                    <Check className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadGlb()}
                    disabled={isExportingGlb}
                    className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-800/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#18223D]"
                  >
                    <Download className="h-4 w-4" />
                    {isExportingGlb ? 'Exporting...' : 'Download .GLB'}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="flex min-h-[380px] flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-900 p-8 text-center text-white dark:bg-[#7C3AED] dark:border-slate-800/80">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#FF4D3D]/20 text-[#FF4D3D]">
                <Box className="h-8 w-8" />
              </div>
              <h2 className="mt-4 text-lg font-extrabold">
                Upload an Image to Generate Your Rigged 3D Model
              </h2>
              <p className="mt-2 max-w-md text-xs leading-relaxed text-slate-300">
                Upload any human portrait, cartoon character, mascot, or animal photo. TALK3D automatically removes the background, detects the head &amp; mouth lip-sync split, builds articulated arms, legs, and joints, and lets you Walk, Run, Dance, Jump &amp; Talk!
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2 text-[11px] font-semibold text-slate-300">
                <span className="rounded-lg bg-slate-800 px-3 py-1.5">
                  <Sparkles className="mr-1 inline h-3.5 w-3.5 text-[#FF4D3D]" />
                  Auto Lip-Sync Jaw
                </span>
                <span className="rounded-lg bg-slate-800 px-3 py-1.5">Walk &amp; Run</span>
                <span className="rounded-lg bg-slate-800 px-3 py-1.5">Dance &amp; Jump</span>
                <span className="rounded-lg bg-slate-800 px-3 py-1.5">2-Model Duet Ready</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (isModal) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Image to 3D Rigging Studio"
        onClick={onClose}
        className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/65 p-0 sm:items-center sm:p-4"
      >
        <div onClick={(e) => e.stopPropagation()} className="w-full max-w-6xl">
          {content}
        </div>
      </div>
    );
  }

  return content;
};
