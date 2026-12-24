import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Film,
  Mic,
  Download,
  Heart,
  Clock,
  Settings,
  Trash2,
  Play,
  LogIn,
  LogOut,
  Share2,
  Bookmark,
  Check,
  Bell,
  BellOff,
  Sun,
  Moon,
  Monitor,
} from 'lucide-react';
import type { ThemePreference } from '../hooks/useSystemTheme';
import type {
  CharacterConfig,
  CreditTransactionItem,
  CreditWalletState,
  ProjectRecord,
  ScenePresetRecord,
  UserProfileData,
} from '../types/talk3d';
import { CHARACTERS, getBackgroundById, getCharacterById } from '../config/appConfig';
import { loadMediaBlob } from '../services/localMediaStore';
import type {
  BrowserNotifPermission,
  NotificationStatus,
} from '../services/notificationService';
import { CreditWalletCard } from './CreditWallet';

interface DashboardViewProps {
  userProfile: UserProfileData | null;
  isSignedIn: boolean;
  wallet: CreditWalletState | null;
  walletLoading?: boolean;
  walletError?: string | null;
  walletTransactions: CreditTransactionItem[];
  projects: ProjectRecord[];
  scenePresets?: ScenePresetRecord[];
  favoriteIds: string[];
  recentIds: string[];
  remoteModels?: CharacterConfig[];
  exportCount: number;
  onSignIn: () => void;
  onSignOut: () => void;
  onOpenPlans: () => void;
  onRefreshWallet?: () => void;
  onUpdateDisplayName: (name: string) => Promise<void>;
  onOpenProjectInStudio: (project: ProjectRecord) => void;
  onDeleteProject: (projectId: string) => void;
  onOpenScenePresetInStudio?: (preset: ScenePresetRecord) => void;
  onDeleteScenePreset?: (presetId: string) => void;
  onSelectCharacterForStudio: (char: CharacterConfig) => void;
  onToggleFavorite: (charId: string) => void;
  notificationStatus?: NotificationStatus | null;
  notificationPermission?: BrowserNotifPermission;
  notificationBusy?: boolean;
  notificationMessage?: string | null;
  onToggleDailyNotifications?: (enable: boolean) => void;
  onSendTestNotification?: () => void;
  themePreference?: ThemePreference;
  onChangeThemePreference?: (pref: ThemePreference) => void;
  initialTab?: DashTab | null;
  onClearInitialTab?: () => void;
}

export type DashTab = 'videos' | 'recordings' | 'presets' | 'downloads' | 'characters' | 'settings';

export const DashboardView: React.FC<DashboardViewProps> = ({
  userProfile,
  isSignedIn,
  wallet,
  walletLoading = false,
  walletError = null,
  walletTransactions,
  projects,
  scenePresets = [],
  favoriteIds,
  recentIds,
  remoteModels = [],
  exportCount,
  onSignIn,
  onSignOut,
  onOpenPlans,
  onRefreshWallet,
  onUpdateDisplayName,
  onOpenProjectInStudio,
  onDeleteProject,
  onOpenScenePresetInStudio,
  onDeleteScenePreset,
  onSelectCharacterForStudio,
  onToggleFavorite,
  notificationStatus = null,
  notificationPermission = 'default',
  notificationBusy = false,
  notificationMessage = null,
  onToggleDailyNotifications,
  onSendTestNotification,
  themePreference = 'system',
  onChangeThemePreference,
  initialTab = null,
  onClearInitialTab,
}) => {
  const [tab, setTab] = useState<DashTab>(initialTab || 'videos');
  useEffect(() => {
    if (initialTab) {
      setTab(initialTab);
      onClearInitialTab?.();
    }
  }, [initialTab, onClearInitialTab]);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  previewUrlRef.current = previewUrl;
  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);
  const [previewTitle, setPreviewTitle] = useState<string>('');
  const [nameInput, setNameInput] = useState(userProfile?.displayName || '');
  const [savingName, setSavingName] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const exportedVideos = useMemo(() => projects.filter((p) => p.exported), [projects]);
  const downloadedItems = useMemo(() => projects.filter((p) => p.downloaded), [projects]);
  const allCatalogChars = useMemo(
    () => [...CHARACTERS, ...remoteModels],
    [remoteModels]
  );
  const favoriteChars = useMemo(
    () => allCatalogChars.filter((c) => favoriteIds.includes(c.id)),
    [allCatalogChars, favoriteIds]
  );
  const recentChars = useMemo(
    () =>
      recentIds
        .map((id) => allCatalogChars.find((c) => c.id === id))
        .filter((c): c is CharacterConfig => Boolean(c)),
    [allCatalogChars, recentIds]
  );

  const handlePlayLocalVideo = async (project: ProjectRecord) => {
    setActionNotice(null);
    const blob = await loadMediaBlob(project.id, 'video');
    if (!blob) {
      setActionNotice(
        'This video file was exported on another device or cleared from browser storage. Open it in Studio to re-export.'
      );
      return;
    }
    const url = URL.createObjectURL(blob);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });
    setPreviewTitle(project.title);
  };

  const handleDownloadSavedVideo = async (project: ProjectRecord) => {
    setActionNotice(null);
    const blob = await loadMediaBlob(project.id, 'video');
    if (!blob) {
      setActionNotice('Local video file not found in this browser. Open in Studio to regenerate.');
      return;
    }
    const ext = blob.type.includes('webm') ? 'webm' : 'mp4';
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'talk3d'}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const handleShareSavedVideo = async (project: ProjectRecord) => {
    const blob = await loadMediaBlob(project.id, 'video');
    if (!blob) {
      setActionNotice('Local video file not found in this browser.');
      return;
    }
    const ext = blob.type.includes('webm') ? 'webm' : 'mp4';
    const file = new File([blob], `${project.id}.${ext}`, { type: blob.type || 'video/mp4' });
    if (navigator.share && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ title: project.title, files: [file] });
        return;
      } catch {
        // User cancelled or unsupported
      }
    }
    await handleDownloadSavedVideo(project);
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim()) return;
    setSavingName(true);
    try {
      await onUpdateDisplayName(nameInput.trim());
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setSavingName(false);
    }
  };

  const renderProjectRow = (project: ProjectRecord, mode: 'video' | 'recording') => {
    const char = getCharacterById(project.characterId);
    const dateStr = new Date(project.createdAtMs).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });

    return (
      <div
        key={project.id}
        className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center dark:border-slate-800/80 dark:bg-[#131B31]"
      >
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{project.title}</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {char.name} · {char.emotionLabel} ·{' '}
            <span className="font-mono-tabular">{project.durationSec.toFixed(1)}s</span> ·{' '}
            {project.aspectRatio} · {dateStr}
          </p>
          {project.transcript && (
            <p className="mt-1 truncate text-xs text-slate-600 dark:text-slate-300">“{project.transcript}”</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {mode === 'video' && (
            <>
              <button
                type="button"
                onClick={() => handlePlayLocalVideo(project)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#7C3AED] px-3.5 text-xs font-semibold text-white hover:bg-[#6D28D9]"
              >
                <Play className="h-3.5 w-3.5" />
                Watch
              </button>
              <button
                type="button"
                onClick={() => handleDownloadSavedVideo(project)}
                aria-label="Download video"
                className="flex h-[40px] w-[40px] items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-[#18223D]"
              >
                <Download className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => handleShareSavedVideo(project)}
                aria-label="Share video"
                className="flex h-[40px] w-[40px] items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-[#18223D]"
              >
                <Share2 className="h-4 w-4" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => onOpenProjectInStudio(project)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-100 dark:hover:bg-[#18223D]"
          >
            Open in Studio
          </button>

          <button
            type="button"
            onClick={() => onDeleteProject(project.id)}
            aria-label="Delete item"
            className="flex h-[40px] w-[40px] items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-400 dark:hover:border-red-500/40 dark:hover:bg-red-500/15 dark:hover:text-red-400"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-6 pb-24 sm:px-6 lg:px-8 lg:pb-14">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            My Creations &amp; Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {isSignedIn && userProfile
              ? `Signed in as ${userProfile.displayName} · ${wallet?.planName || 'Free Creator'} · ${exportCount} videos exported`
              : `Guest mode · Stored locally on this device · ${exportCount} videos exported`}
          </p>
        </div>

        {isSignedIn ? (
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 text-xs font-bold text-red-700 hover:bg-red-100 whitespace-nowrap shrink-0 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300"
          >
            <LogOut className="h-4 w-4" />
            Logout
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            className="t3d-btn-primary inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-xs font-bold whitespace-nowrap shrink-0"
          >
            <LogIn className="h-4 w-4" />
            Sign in with Google to Sync
          </button>
        )}
      </div>

      {/* Live Credit Wallet & Subscription Status */}
      <div className="mt-5">
        <CreditWalletCard
          wallet={wallet}
          loading={walletLoading}
          error={walletError}
          onRetry={onRefreshWallet}
          transactions={walletTransactions}
          onUpgradeClick={onOpenPlans}
        />
      </div>

      {/* Dashboard Navigation Tabs */}
      <div className="mt-6 flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        {(
          [
            { id: 'videos', label: `My Videos (${exportedVideos.length})`, icon: Film },
            { id: 'recordings', label: `Saved Recordings (${projects.length})`, icon: Mic },
            { id: 'presets', label: `Scene Presets (${scenePresets.length})`, icon: Bookmark },
            { id: 'downloads', label: `Downloads (${downloadedItems.length})`, icon: Download },
            { id: 'characters', label: 'Favorites & Recent', icon: Heart },
            { id: 'settings', label: 'Account Settings', icon: Settings },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#7C3AED] text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#131B31] dark:text-slate-300 dark:hover:bg-[#18223D]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {actionNotice && (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          {actionNotice}
        </div>
      )}

      {/* Inline Video Player Drawer when watching a saved video */}
      {previewUrl && (
        <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800/80 dark:bg-[#131B31]">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm font-bold text-slate-900 dark:text-white">{previewTitle}</p>
            <button
              type="button"
              onClick={() => {
                URL.revokeObjectURL(previewUrl);
                setPreviewUrl(null);
              }}
              className="text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              Close player
            </button>
          </div>
          <video
            src={previewUrl}
            controls
            autoPlay
            playsInline
            className="max-h-96 w-full rounded-xl bg-slate-950 object-contain"
          />
        </div>
      )}

      {/* Tab Content */}
      <div className="mt-6">
        {tab === 'videos' && (
          <div className="space-y-3">
            {exportedVideos.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800/80 dark:bg-[#131B31]">
                <Film className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
                <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">No exported videos yet</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Record your voice in the Studio and click Generate Video to save clips here.
                </p>
              </div>
            ) : (
              exportedVideos.map((p) => renderProjectRow(p, 'video'))
            )}
          </div>
        )}

        {tab === 'recordings' && (
          <div className="space-y-3">
            {projects.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800/80 dark:bg-[#131B31]">
                <Mic className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
                <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">No saved recordings yet</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Every voice recording you capture in Studio is saved here for instant re-use.
                </p>
              </div>
            ) : (
              projects.map((p) => renderProjectRow(p, 'recording'))
            )}
          </div>
        )}

        {tab === 'presets' && (
          <div className="space-y-3">
            {scenePresets.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800/80 dark:bg-[#131B31]">
                <Bookmark className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
                <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">No saved scene presets yet</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Save your favorite character + wardrobe + VFX + background setup in Studio → Scene tab to reuse anytime across devices.
                </p>
              </div>
            ) : (
              scenePresets.map((preset) => {
                const presetChar = getCharacterById(preset.characterId);
                const bg = getBackgroundById(preset.backgroundId);
                return (
                  <div
                    key={preset.id}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center dark:border-slate-800/80 dark:bg-[#131B31]"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{preset.name}</p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {presetChar.name} · {preset.action} · {preset.reaction} · {bg.name}
                        {preset.cameraFx?.colorFilter && preset.cameraFx.colorFilter !== 'none'
                          ? ` · ${preset.cameraFx.colorFilter}`
                          : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {onOpenScenePresetInStudio && (
                        <button
                          type="button"
                          onClick={() => onOpenScenePresetInStudio(preset)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#7C3AED] px-3.5 text-xs font-semibold text-white hover:bg-[#6D28D9]"
                        >
                          Open in Studio
                        </button>
                      )}
                      {onDeleteScenePreset && (
                        <button
                          type="button"
                          onClick={() => onDeleteScenePreset(preset.id)}
                          aria-label="Delete scene preset"
                          className="flex h-[40px] w-[40px] items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-400 dark:hover:border-red-500/40 dark:hover:bg-red-500/15 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === 'downloads' && (
          <div className="space-y-3">
            {downloadedItems.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800/80 dark:bg-[#131B31]">
                <Download className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
                <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">No download history yet</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Videos you download from TALK3D will appear here.
                </p>
              </div>
            ) : (
              downloadedItems.map((p) => renderProjectRow(p, 'video'))
            )}
          </div>
        )}

        {tab === 'characters' && (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#131B31]">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Heart className="h-4 w-4 text-[#FF4D3D]" />
                Favorite Characters ({favoriteChars.length})
              </h2>
              {favoriteChars.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                  Tap the heart icon on any character card to bookmark it here.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                  {favoriteChars.map((c) => (
                    <li key={c.id} className="flex items-center justify-between py-3">
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">{c.name}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{c.emotionLabel}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectCharacterForStudio(c)}
                          className="min-h-[38px] rounded-lg bg-[#7C3AED] px-3 text-xs font-semibold text-white hover:bg-[#6D28D9]"
                        >
                          Record
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(c.id)}
                          className="min-h-[38px] rounded-lg border border-slate-200 px-2.5 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-[#18223D]"
                        >
                          Remove
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800/80 dark:bg-[#131B31]">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Clock className="h-4 w-4 text-slate-600 dark:text-slate-400" />
                Recently Used ({recentChars.length})
              </h2>
              {recentChars.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                  Characters you record with will appear here automatically.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                  {recentChars.map((c) => (
                    <li key={c.id} className="flex items-center justify-between py-3">
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">{c.name}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{c.emotionLabel}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectCharacterForStudio(c)}
                        className="t3d-btn-primary min-h-[38px] rounded-lg px-3 text-xs font-semibold"
                      >
                        Open Studio
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        {tab === 'settings' && (
          <div className="max-w-xl rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800/80 dark:bg-[#131B31]">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Account Settings</h2>

            {/* Automatic Theme Selector (System Default + Optional Override) */}
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-[#0E1528]">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">Appearance</h3>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    Automatically follows your device Dark or Light Mode by default.
                  </p>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'system', label: 'System', icon: Monitor },
                    { id: 'light', label: 'Light', icon: Sun },
                    { id: 'dark', label: 'Dark', icon: Moon },
                  ] as const
                ).map((opt) => {
                  const Icon = opt.icon;
                  const active = themePreference === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeThemePreference?.(opt.id)}
                      className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-[#7C3AED] bg-[#7C3AED] text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#131B31] dark:text-slate-300 dark:hover:bg-[#18223D]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {isSignedIn && userProfile ? (
              <div className="mt-5 space-y-5">
                <form onSubmit={handleSaveName} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Display Name
                    </label>
                    <input
                      type="text"
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      maxLength={100}
                      className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-[#7C3AED] focus:outline-none dark:border-slate-700 dark:bg-[#0E1528] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Email</label>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{userProfile.email}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="submit"
                      disabled={savingName}
                      className="t3d-btn-primary min-h-[44px] rounded-xl px-5 text-xs font-bold disabled:opacity-50"
                    >
                      {savingName ? 'Saving...' : 'Save Profile'}
                    </button>
                    {savedNotice && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        <Check className="h-4 w-4" />
                        Saved
                      </span>
                    )}
                  </div>
                </form>

                <div id="notifications-settings" className="scroll-mt-24 border-t border-slate-100 pt-5 dark:border-slate-800">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                        {notificationStatus?.enabled ? (
                          <Bell className="h-4 w-4 text-[#FF4D3D]" />
                        ) : (
                          <BellOff className="h-4 w-4 text-slate-400" />
                        )}
                        Daily Notifications (6:00 AM &amp; 6:00 PM IST)
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        सुबह 6 बजे और शाम 6 बजे 3D Reel आइडिया और क्रिएटर रिमाइंडर।
                      </p>
                      <p className="mt-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Browser permission:{' '}
                        <span
                          className={
                            notificationPermission === 'granted'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : notificationPermission === 'denied'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-700 dark:text-slate-300'
                          }
                        >
                          {notificationPermission === 'granted'
                            ? 'Allowed'
                            : notificationPermission === 'denied'
                              ? 'Blocked in browser'
                              : notificationPermission === 'unsupported'
                                ? 'Not supported'
                                : 'Not enabled'}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(notificationStatus?.enabled)}
                      aria-label="Toggle daily 6 AM and 6 PM notifications"
                      disabled={notificationBusy || notificationPermission === 'unsupported'}
                      onClick={() =>
                        onToggleDailyNotifications?.(!notificationStatus?.enabled)
                      }
                      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-[#7C3AED] focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:focus:ring-offset-[#131B31] ${
                        notificationStatus?.enabled ? 'bg-[#7C3AED]' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                          notificationStatus?.enabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-2 text-[11px] text-slate-600 sm:grid-cols-2 dark:text-slate-400">
                    <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-[#0E1528]">
                      <span className="font-bold text-slate-800 dark:text-slate-200">Morning · 6:00 AM IST</span>
                      <p className="mt-0.5">नया वायरल 3D Reel व Story आइडिया</p>
                    </div>
                    <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-[#0E1528]">
                      <span className="font-bold text-slate-800 dark:text-slate-200">Evening · 6:00 PM IST</span>
                      <p className="mt-0.5">प्राइम-टाइम Shorts बनाने का रिमाइंडर</p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold">
                    <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-400">
                      <span>
                        Device Token:{' '}
                        <span
                          className={
                            notificationStatus?.hasToken
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }
                        >
                          {notificationStatus?.hasToken
                            ? `Registered (${notificationStatus.deviceCount})`
                            : 'Not registered'}
                        </span>
                      </span>
                      <span>
                        Server Push:{' '}
                        <span
                          className={
                            notificationStatus?.fcmServerReady
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }
                        >
                          {notificationStatus?.fcmServerReady ? 'Ready' : 'Not configured'}
                        </span>
                      </span>
                    </div>
                    {onSendTestNotification && (
                      <button
                        type="button"
                        disabled={notificationBusy || notificationPermission === 'unsupported'}
                        onClick={onSendTestNotification}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]"
                      >
                        <Bell className="h-3.5 w-3.5" />
                        Send Test Notification
                      </button>
                    )}
                  </div>

                  {notificationMessage && (
                    <p className="mt-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-slate-700 dark:bg-[#0E1528] dark:text-slate-300">
                      {notificationMessage}
                    </p>
                  )}
                </div>

                <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-[#18223D]"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign Out
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-3 space-y-4">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  You are currently browsing TALK3D in Preview Mode. Live character preview is
                  available; sign in with Google and activate a Creator Subscription (₹299/month or
                  ₹2,999/year) to unlock HD Video Export, 10 Real 3D Outfits, Scenic 3D Worlds,
                  Hand Tools, AI Text-to-Speech, and Image-to-3D across devices.
                </p>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="t3d-btn-primary inline-flex min-h-[46px] items-center gap-2 rounded-xl px-5 text-xs font-bold"
                >
                  <LogIn className="h-4 w-4" />
                  Sign in with Google
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
