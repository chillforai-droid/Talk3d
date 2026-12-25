import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Home,
  Mic,
  BookOpen,
  Mail,
  LogIn,
  LogOut,
  User as UserIcon,
  Film,
  Bell,
  X,
  Menu,
  Plus,
  Users,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  APP_CONFIG,
  CHARACTERS,
  customRigToCharacterConfig,
  getCharacterById,
  isSubscriptionActive,
  setRegisteredCustomCharacters,
  setRegisteredRemoteCharacters,
  SUBSCRIPTION_PLANS,
} from './config/appConfig';
import type {
  CharacterConfig,
  CreditTransactionItem,
  CreditWalletState,
  CustomRigModel,
  FeedbackEntry,
  FeedbackSubmitPayload,
  ProjectRecord,
  PublicPlansResponse,
  ReactionType,
  ScenePresetRecord,
  UserProfileData,
} from './types/talk3d';
import {
  clearGuestSession,
  fetchPublicPlans,
  fetchWalletState,
  migrateGuestWalletToUser,
} from './services/billingService';
import { CreditWalletChip } from './components/CreditWallet';
import { Talk3dLogo } from './components/Talk3dLogo';
import { useSystemTheme } from './hooks/useSystemTheme';
import {
  deleteUserCustomModel,
  deleteUserProject,
  deleteUserScenePreset,
  ensureUserProfile,
  firebaseInitError,
  incrementUserExports,
  listPublicFeedback,
  listUserCustomModels,
  listUserProjects,
  listUserScenePresets,
  savePublicFeedback,
  saveUserCustomModel,
  saveUserFeedback,
  saveUserProject,
  saveUserScenePreset,
  signInWithGoogle,
  signOutUser,
  subscribeToAuth,
  updateUserDisplayName,
  updateUserFavorites,
  updateUserRecents,
} from './firebase';
import {
  deleteCustomRigModel,
  deleteProjectMedia,
  loadCustomRigModels,
  loadLocalExportCount,
  loadLocalFavorites,
  loadLocalFeedback,
  loadLocalProjects,
  loadLocalRecents,
  loadLocalScenePresets,
  saveCustomRigModel,
  saveLocalExportCount,
  saveLocalFavorites,
  saveLocalFeedback,
  saveLocalProjects,
  saveLocalRecents,
  saveLocalScenePresets,
} from './services/localMediaStore';
import { preloadCutoutImage } from './engine/imageTo3dAnalyzer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomeView } from './components/HomeView';
import { NotificationPromptModal } from './components/NotificationPromptModal';
import {
  disableDailyNotifications,
  enableDailyNotifications,
  fetchNotificationStatus,
  getBrowserNotificationPermission,
  hasDismissedNotificationPrompt,
  isWebPushEnvironmentSupported,
  markNotificationPromptDismissed,
  sendTestDailyNotification,
  subscribeForegroundNotifications,
  type BrowserNotifPermission,
  type ForegroundNotificationPayload,
  type NotificationStatus,
} from './services/notificationService';
import {
  SUPPORT_EMAIL,
  SUPPORT_EMAIL_SECONDARY,
  SUPPORT_PHONE,
  SUPPORT_PHONE_HREF,
} from './components/ContactView';
import { fetchRemoteModelsCatalog } from './services/remoteModelsService';

const StudioView = lazy(() =>
  import('./components/StudioView').then((m) => ({ default: m.StudioView }))
);
const StoryModeView = lazy(() =>
  import('./components/StoryModeView').then((m) => ({ default: m.StoryModeView }))
);
const DashboardView = lazy(() =>
  import('./components/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const PlansView = lazy(() =>
  import('./components/PlansView').then((m) => ({ default: m.PlansView }))
);
const HowToUseView = lazy(() =>
  import('./components/HowToUseView').then((m) => ({ default: m.HowToUseView }))
);
const ContactView = lazy(() =>
  import('./components/ContactView').then((m) => ({ default: m.ContactView }))
);
const FeedbackView = lazy(() =>
  import('./components/FeedbackView').then((m) => ({ default: m.FeedbackView }))
);
const ImageTo3DWorkspace = lazy(() =>
  import('./components/ImageTo3DWorkspace').then((m) => ({ default: m.ImageTo3DWorkspace }))
);
const MotionMimicView = lazy(() =>
  import('./components/MotionMimicView').then((m) => ({ default: m.MotionMimicView }))
);
const CharacterCreatorView = lazy(() =>
  import('./components/CharacterCreatorView').then((m) => ({ default: m.CharacterCreatorView }))
);
import {
  generatedSpecToCharacterConfig,
  loadSavedGeneratedSpecs,
} from './engine/characterGenerator/characterStore';
import type { CharacterSpec } from './engine/characterGenerator/types';
const AboutView = lazy(() =>
  import('./components/InfoPagesView').then((m) => ({ default: m.AboutView }))
);
const FaqView = lazy(() =>
  import('./components/InfoPagesView').then((m) => ({ default: m.FaqView }))
);
const PrivacyPolicyView = lazy(() =>
  import('./components/InfoPagesView').then((m) => ({ default: m.PrivacyPolicyView }))
);
const TermsOfServiceView = lazy(() =>
  import('./components/InfoPagesView').then((m) => ({ default: m.TermsOfServiceView }))
);
const RefundPolicyView = lazy(() =>
  import('./components/InfoPagesView').then((m) => ({ default: m.RefundPolicyView }))
);
const ShippingPolicyView = lazy(() =>
  import('./components/InfoPagesView').then((m) => ({ default: m.ShippingPolicyView }))
);
const AiTalkingAvatarView = lazy(() =>
  import('./components/SeoLandingPagesView').then((m) => ({ default: m.AiTalkingAvatarView }))
);
const CharacterStudioSeoView = lazy(() =>
  import('./components/SeoLandingPagesView').then((m) => ({ default: m.CharacterStudioSeoView }))
);
const TalkingAnimalCharactersView = lazy(() =>
  import('./components/SeoLandingPagesView').then((m) => ({
    default: m.TalkingAnimalCharactersView,
  }))
);
const AiLipSyncSeoView = lazy(() =>
  import('./components/SeoLandingPagesView').then((m) => ({ default: m.AiLipSyncSeoView }))
);
const TextToTalkingAvatarView = lazy(() =>
  import('./components/SeoLandingPagesView').then((m) => ({
    default: m.TextToTalkingAvatarView,
  }))
);
const ComparisonsView = lazy(() =>
  import('./components/SeoLandingPagesView').then((m) => ({ default: m.ComparisonsView }))
);
const NotFoundView = lazy(() =>
  import('./components/SeoLandingPagesView').then((m) => ({ default: m.NotFoundView }))
);
import {
  getPathForPage,
  resolvePageFromPath,
  type AppPage,
} from './config/seoConfig';
import { useRouteSeo } from './hooks/useRouteSeo';

export default function App() {
  const [currentPath, setCurrentPath] = useState<string>(() => window.location.pathname || '/');
  const [page, setPage] = useState<AppPage>(() => resolvePageFromPath(window.location.pathname));
  const [showCharacterCreator, setShowCharacterCreator] = useState<boolean>(
    () => window.location.hash === '#character-creator' || window.location.hash === '#character-customizer'
  );
  const [creatorInitialMode, setCreatorInitialMode] = useState<'existing' | 'create'>(
    () => (window.location.hash === '#character-creator' ? 'create' : 'existing')
  );
  const [dashboardInitialTab, setDashboardInitialTab] = useState<
    'videos' | 'recordings' | 'presets' | 'downloads' | 'characters' | 'settings' | null
  >(null);
  const [studioInitialSection, setStudioInitialSection] = useState<'tts' | 'voice' | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { preference: themePreference, setPreference: setThemePreference } = useSystemTheme();

  useRouteSeo(page);

  const scrollToHashElement = useCallback((hashId: string) => {
    const cleanId = hashId.replace(/^#/, '');
    if (!cleanId) return;
    let attempts = 0;
    const tryScroll = () => {
      const el = document.getElementById(cleanId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      if (attempts++ < 20) {
        window.setTimeout(tryScroll, 100);
      }
    };
    window.setTimeout(tryScroll, 40);
  }, []);

  const openCharacterCreator = useCallback((mode: 'existing' | 'create' = 'existing') => {
    setMobileMenuOpen(false);
    setCreatorInitialMode(mode);
    setShowCharacterCreator(true);
    const hash = mode === 'create' ? '#character-creator' : '#character-customizer';
    try {
      const nextUrl = `${window.location.pathname}${hash}`;
      if (window.location.hash !== hash) {
        window.history.pushState({ page, creatorMode: mode }, '', nextUrl);
      }
    } catch {
      // Non-fatal in restricted iframe environments
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [page]);

  const navigateTo = useCallback((nextPage: AppPage, hash?: string) => {
    setShowCharacterCreator(false);
    setMobileMenuOpen(false);
    const targetPath = getPathForPage(nextPage);
    const cleanHash = hash ? `#${hash.replace(/^#/, '')}` : '';
    setPage(nextPage);
    setCurrentPath(targetPath);
    try {
      const targetUrl = `${targetPath}${cleanHash}`;
      if (window.location.pathname !== targetPath || window.location.hash !== cleanHash) {
        window.history.pushState({ page: nextPage }, '', targetUrl);
      }
    } catch {
      // Non-fatal in restricted iframe environments
    }
    if (cleanHash) {
      scrollToHashElement(cleanHash);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [scrollToHashElement]);

  useEffect(() => {
    const syncFromLocation = () => {
      const nextPath = window.location.pathname || '/';
      const nextHash = window.location.hash || '';
      setCurrentPath(nextPath);
      setPage(resolvePageFromPath(nextPath));
      if (nextHash === '#character-creator' || nextHash === '#character-customizer') {
        setCreatorInitialMode(nextHash === '#character-creator' ? 'create' : 'existing');
        setShowCharacterCreator(true);
      } else {
        setShowCharacterCreator(false);
        if (nextHash === '#notifications-settings') {
          setDashboardInitialTab('settings');
        }
        if (nextHash) {
          scrollToHashElement(nextHash);
        }
      }
    };
    if (window.location.hash === '#notifications-settings') {
      setDashboardInitialTab('settings');
      scrollToHashElement('#notifications-settings');
    } else if (
      window.location.hash &&
      window.location.hash !== '#character-creator' &&
      window.location.hash !== '#character-customizer'
    ) {
      scrollToHashElement(window.location.hash);
    }
    window.addEventListener('popstate', syncFromLocation);
    return () => window.removeEventListener('popstate', syncFromLocation);
  }, [scrollToHashElement]);
  const [selectedCharacter, setSelectedCharacter] = useState<CharacterConfig>(CHARACTERS[0]); // Raja Rooster default highlight
  const [selectedReaction, setSelectedReaction] = useState<ReactionType>(
    CHARACTERS[0].defaultReaction ?? CHARACTERS[0].emotion
  );
  const [projectToLoad, setProjectToLoad] = useState<ProjectRecord | null>(null);
  const [presetToLoad, setPresetToLoad] = useState<ScenePresetRecord | null>(null);
  const [pendingAudioFile, setPendingAudioFile] = useState<File | null>(null);
  const [pendingPartnerCharacter, setPendingPartnerCharacter] = useState<CharacterConfig | null>(null);

  // Auth & Profile state
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfileData | null>(null);
  const [authError, setAuthError] = useState<string | null>(() => firebaseInitError);
  const [wallet, setWallet] = useState<CreditWalletState | null>(null);
  const [walletTransactions, setWalletTransactions] = useState<CreditTransactionItem[]>([]);
  const [plansConfig, setPlansConfig] = useState<PublicPlansResponse | null>(null);
  const [walletLoading, setWalletLoading] = useState<boolean>(true);
  const [walletError, setWalletError] = useState<string | null>(null);
  const walletReqSeqRef = useRef(0);

  // Daily FCM Push Notifications state (6:00 AM & 6:00 PM IST)
  const [notifStatus, setNotifStatus] = useState<NotificationStatus | null>(null);
  const [notifPermission, setNotifPermission] = useState<BrowserNotifPermission>(() =>
    getBrowserNotificationPermission()
  );
  const [notifBusy, setNotifBusy] = useState(false);
  const [notifMessage, setNotifMessage] = useState<string | null>(null);
  const [showNotifPrompt, setShowNotifPrompt] = useState(false);
  const [foregroundToast, setForegroundToast] = useState<ForegroundNotificationPayload | null>(null);

  const refreshWallet = async () => {
    const reqId = ++walletReqSeqRef.current;
    setWalletLoading(true);
    setWalletError(null);
    try {
      let res;
      try {
        res = await fetchWalletState();
      } catch {
        await new Promise((r) => window.setTimeout(r, 450));
        if (reqId !== walletReqSeqRef.current) return;
        res = await fetchWalletState();
      }
      if (reqId !== walletReqSeqRef.current) return;
      setWallet(res.wallet);
      setWalletTransactions(res.transactions || []);
      setWalletError(null);
    } catch (err) {
      if (reqId !== walletReqSeqRef.current) return;
      const msg = err instanceof Error ? err.message : 'Could not load credit wallet.';
      setWalletError(msg);
    } finally {
      if (reqId === walletReqSeqRef.current) {
        setWalletLoading(false);
      }
    }
  };

  useEffect(() => {
    void fetchPublicPlans().then(setPlansConfig).catch(() => {});
  }, []);

  // Local + Cloud synchronized workspace state
  const [projects, setProjects] = useState<ProjectRecord[]>(() => loadLocalProjects());
  const [scenePresets, setScenePresets] = useState<ScenePresetRecord[]>(() => loadLocalScenePresets());
  const [feedbackList, setFeedbackList] = useState<FeedbackEntry[]>(() => loadLocalFeedback());
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => loadLocalFavorites());
  const [recentIds, setRecentIds] = useState<string[]>(() => loadLocalRecents());
  const [exportCount, setExportCount] = useState<number>(() => loadLocalExportCount());
  const [customModels, setCustomModels] = useState<CustomRigModel[]>([]);
  const [generatedSpecs, setGeneratedSpecs] = useState<CharacterSpec[]>(() => loadSavedGeneratedSpecs());
  const generatedCharacters = useMemo(
    () => generatedSpecs.map(generatedSpecToCharacterConfig),
    [generatedSpecs]
  );
  const [remoteModels, setRemoteModels] = useState<CharacterConfig[]>([]);
  const [remoteModelsConfigured, setRemoteModelsConfigured] = useState(false);
  const [syncingRemoteModels, setSyncingRemoteModels] = useState(false);

  const syncRemoteModels = async (forceRefresh = false) => {
    setSyncingRemoteModels(true);
    try {
      const catalog = await fetchRemoteModelsCatalog(forceRefresh);
      setRemoteModelsConfigured(catalog.configured);
      setRegisteredRemoteCharacters(catalog.models);
      setRemoteModels(catalog.models);
    } finally {
      setSyncingRemoteModels(false);
    }
  };

  // Auto-sync external GitHub 3D GLB model repository on mount (zero code changes needed!)
  useEffect(() => {
    let active = true;
    void fetchRemoteModelsCatalog(false).then((catalog) => {
      if (!active) return;
      setRemoteModelsConfigured(catalog.configured);
      setRegisteredRemoteCharacters(catalog.models);
      setRemoteModels(catalog.models);
    });
    return () => {
      active = false;
    };
  }, []);

  // Load saved custom Image-to-3D rigged models from IndexedDB & keep registry synced
  useEffect(() => {
    let active = true;
    void loadCustomRigModels().then(async (models) => {
      if (!active || models.length === 0) return;
      await Promise.all(
        models.flatMap((m) => [
          preloadCutoutImage(m.cutoutImageDataUrl).catch(() => {}),
          m.faceCropDataUrl ? preloadCutoutImage(m.faceCropDataUrl).catch(() => {}) : Promise.resolve(),
        ])
      );
      if (!active) return;
      setRegisteredCustomCharacters(models);
      setCustomModels(models);
    });
    return () => {
      active = false;
    };
  }, []);

  // Load public community feedback from Firestore (only when viewing feedback or after idle delay)
  useEffect(() => {
    let active = true;
    const loadFeedback = () => {
      void listPublicFeedback().then((cloudFeedback) => {
        if (!active || cloudFeedback.length === 0) return;
        setFeedbackList((prev) => {
          const byId = new Map<string, FeedbackEntry>();
          for (const f of prev) byId.set(f.id, f);
          for (const f of cloudFeedback) byId.set(f.id, f);
          return Array.from(byId.values())
            .sort((a, b) => b.createdAtMs - a.createdAtMs)
            .slice(0, 50);
        });
      });
    };
    if (page === 'feedback') {
      loadFeedback();
      return () => {
        active = false;
      };
    }
    const timer = window.setTimeout(loadFeedback, 5000);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [page]);

  // Subscribe to Firebase Auth & sync Firestore profile/projects + backend Credit Wallet
  useEffect(() => {
    const unsub = subscribeToAuth(async (user) => {
      setAuthUser(user);
      if (!user) {
        setUserProfile(null);
        setProjects(loadLocalProjects());
        setScenePresets(loadLocalScenePresets());
        setFavoriteIds(loadLocalFavorites());
        setRecentIds(loadLocalRecents());
        setExportCount(loadLocalExportCount());
        setNotifStatus(null);
        setNotifMessage(null);
        void refreshWallet();
        return;
      }
      void fetchNotificationStatus(user).then((status) => {
        if (status) setNotifStatus(status);
      });

      try {
        // Safely migrate any active guest credits without duplicating free allowances
        await migrateGuestWalletToUser().catch(() => {});
        await refreshWallet();

        const profile = await ensureUserProfile(user);
        setUserProfile(profile);
        setExportCount(Math.max(profile.exportCount, loadLocalExportCount()));
        if (profile.favoriteCharacterIds.length > 0) {
          setFavoriteIds(profile.favoriteCharacterIds);
        }
        if (profile.recentCharacterIds.length > 0) {
          setRecentIds(profile.recentCharacterIds);
        }

        const [cloudProjects, cloudPresets, cloudModels, localModels] = await Promise.all([
          listUserProjects(user.uid).catch(() => [] as ProjectRecord[]),
          listUserScenePresets(user.uid).catch(() => [] as ScenePresetRecord[]),
          listUserCustomModels(user.uid).catch(() => [] as CustomRigModel[]),
          loadCustomRigModels(),
        ]);

        // Merge cloud project metadata with any local-only guest items
        const local = loadLocalProjects();
        const byId = new Map<string, ProjectRecord>();
        for (const p of local) byId.set(p.id, p);
        for (const p of cloudProjects) byId.set(p.id, p);
        const merged = Array.from(byId.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
        setProjects(merged);

        // Merge cloud scene presets with local presets
        const localPresets = loadLocalScenePresets();
        const presetMap = new Map<string, ScenePresetRecord>();
        for (const sp of localPresets) presetMap.set(sp.id, sp);
        for (const sp of cloudPresets) presetMap.set(sp.id, sp);
        const mergedPresets = Array.from(presetMap.values())
          .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
          .slice(0, 30);
        setScenePresets(mergedPresets);
        saveLocalScenePresets(mergedPresets);

        // Merge cross-device custom Image-to-3D models (prefer local IndexedDB full-res when present)
        if (cloudModels.length > 0 || localModels.length > 0) {
          const modelMap = new Map<string, CustomRigModel>();
          for (const cm of cloudModels) modelMap.set(cm.id, cm);
          for (const lm of localModels) modelMap.set(lm.id, lm);
          const mergedModels = Array.from(modelMap.values())
            .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
            .slice(0, 24);
          await Promise.all(
            mergedModels.flatMap((m) => [
              preloadCutoutImage(m.cutoutImageDataUrl).catch(() => {}),
              m.faceCropDataUrl ? preloadCutoutImage(m.faceCropDataUrl).catch(() => {}) : Promise.resolve(),
            ])
          );
          setRegisteredCustomCharacters(mergedModels);
          setCustomModels(mergedModels);
        }
      } catch (err) {
        console.error('Failed to sync cloud profile:', err);
      }
    });
    return unsub;
  }, []);

  // Show gentle first-visit in-app soft prompt (never native browser permission on load)
  useEffect(() => {
    if (!isWebPushEnvironmentSupported()) return;
    if (getBrowserNotificationPermission() !== 'default') return;
    if (hasDismissedNotificationPrompt()) return;
    const timer = window.setTimeout(() => {
      setShowNotifPrompt(true);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, []);

  // Listen for foreground FCM messages and display clean in-app toast
  useEffect(() => {
    let cleanup: (() => void) | null = null;
    let cancelled = false;
    void subscribeForegroundNotifications((payload) => {
      if (!cancelled) setForegroundToast(payload);
    }).then((unsub) => {
      if (cancelled) unsub();
      else cleanup = unsub;
    });
    return () => {
      cancelled = true;
      if (cleanup) cleanup();
    };
  }, []);

  const handleToggleDailyNotifications = async (enable: boolean) => {
    if (!authUser) {
      setShowNotifPrompt(false);
      await handleSignIn();
      return;
    }
    setNotifBusy(true);
    setNotifMessage(null);
    try {
      if (enable) {
        const res = await enableDailyNotifications(authUser);
        setNotifPermission(res.permission);
        if (res.status) setNotifStatus(res.status);
        setNotifMessage(res.message);
        if (res.ok) setShowNotifPrompt(false);
      } else {
        const res = await disableDailyNotifications(authUser);
        if (res.status) setNotifStatus(res.status);
        setNotifMessage(res.message);
      }
    } finally {
      setNotifBusy(false);
    }
  };

  const handleSendTestNotification = async () => {
    if (!authUser) {
      await handleSignIn();
      return;
    }
    setNotifBusy(true);
    setNotifMessage(null);
    try {
      const res = await sendTestDailyNotification(authUser);
      setNotifMessage(res.message);
      const updated = await fetchNotificationStatus(authUser);
      if (updated) setNotifStatus(updated);
    } finally {
      setNotifBusy(false);
    }
  };

  const handleDismissNotifPrompt = () => {
    markNotificationPromptDismissed();
    setShowNotifPrompt(false);
  };

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in was cancelled.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    }
  };

  const handleSignOut = async () => {
    setWallet(null);
    setWalletTransactions([]);
    await clearGuestSession();
    await signOutUser();
  };

  const recordRecentCharacter = (charId: string) => {
    setRecentIds((prev) => {
      const next = [charId, ...prev.filter((id) => id !== charId)].slice(0, 10);
      saveLocalRecents(next);
      if (authUser) {
        void updateUserRecents(authUser.uid, next).catch(() => {});
      }
      return next;
    });
  };

  const handleToggleFavorite = (charId: string) => {
    setFavoriteIds((prev) => {
      const next = prev.includes(charId)
        ? prev.filter((id) => id !== charId)
        : [charId, ...prev].slice(0, 20);
      saveLocalFavorites(next);
      if (authUser) {
        void updateUserFavorites(authUser.uid, next).catch(() => {});
      }
      return next;
    });
  };

  const handleStartRecordingForCharacter = (char: CharacterConfig) => {
    setSelectedCharacter(char);
    setSelectedReaction(char.defaultReaction ?? char.emotion);
    recordRecentCharacter(char.id);
    navigateTo('studio');
  };

  const handleUploadAudioForCharacter = (char: CharacterConfig, file: File) => {
    setSelectedCharacter(char);
    setSelectedReaction(char.defaultReaction ?? char.emotion);
    recordRecentCharacter(char.id);
    setPendingAudioFile(file);
    navigateTo('studio');
  };

  const handleStartDuetWithPartner = (partner: CharacterConfig) => {
    recordRecentCharacter(selectedCharacter.id);
    recordRecentCharacter(partner.id);
    setPendingPartnerCharacter(partner);
    navigateTo('studio');
  };

  const handleProjectSaved = (project: ProjectRecord) => {
    setProjects((prev) => {
      const next = [project, ...prev.filter((p) => p.id !== project.id)].slice(0, 40);
      saveLocalProjects(next);
      return next;
    });
    if (authUser) {
      void saveUserProject(authUser.uid, project).catch(() => {});
    }
  };

  const handleVideoExported = (project: ProjectRecord) => {
    handleProjectSaved(project);
    setExportCount((prev) => {
      const next = prev + 1;
      saveLocalExportCount(next);
      return next;
    });
    if (authUser) {
      void incrementUserExports(authUser.uid).catch(() => {});
    }
  };

  const handleVideoDownloaded = (projectId: string) => {
    setProjects((prev) => {
      const next = prev.map((p) => (p.id === projectId ? { ...p, downloaded: true } : p));
      saveLocalProjects(next);
      const updated = next.find((p) => p.id === projectId);
      if (updated && authUser) {
        void saveUserProject(authUser.uid, updated).catch(() => {});
      }
      return next;
    });
  };

  const handleDeleteProject = (projectId: string) => {
    setProjects((prev) => {
      const next = prev.filter((p) => p.id !== projectId);
      saveLocalProjects(next);
      return next;
    });
    void deleteProjectMedia(projectId);
    if (authUser) {
      void deleteUserProject(authUser.uid, projectId).catch(() => {});
    }
  };

  const handleOpenProjectInStudio = (project: ProjectRecord) => {
    const char = getCharacterById(project.characterId);
    setSelectedCharacter(char);
    setSelectedReaction(project.emotion);
    setProjectToLoad(project);
    navigateTo('studio');
  };

  const handleSubmitFeedback = async (payload: FeedbackSubmitPayload) => {
    const entry: FeedbackEntry = {
      id: `fb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ownerId: authUser?.uid || 'guest',
      rating: Math.max(1, Math.min(5, Math.round(payload.rating))),
      category: payload.category,
      authorName:
        payload.authorName.trim() ||
        userProfile?.displayName ||
        authUser?.displayName ||
        'Creator',
      message: payload.message.trim().slice(0, 1000),
      quickTags: payload.quickTags.slice(0, 6),
      source: payload.source,
      projectTitle: (payload.projectTitle || '').slice(0, 120),
      characterName: (payload.characterName || '').slice(0, 80),
      createdAtMs: Date.now(),
    };

    setFeedbackList((prev) => {
      const next = [entry, ...prev.filter((item) => item.id !== entry.id)].slice(0, 50);
      saveLocalFeedback(next);
      return next;
    });

    if (authUser) {
      void saveUserFeedback(authUser.uid, entry).catch(() => {});
      void savePublicFeedback(authUser.uid, entry).catch(() => {});
    }
  };

  const handleSaveCustomModel = async (model: CustomRigModel) => {
    await preloadCutoutImage(model.cutoutImageDataUrl).catch(() => {});
    if (model.faceCropDataUrl) {
      await preloadCutoutImage(model.faceCropDataUrl).catch(() => {});
    }
    await saveCustomRigModel(model);
    setCustomModels((prev) => {
      const next = [model, ...prev.filter((m) => m.id !== model.id)].slice(0, 24);
      setRegisteredCustomCharacters(next);
      return next;
    });
    const nextChar = customRigToCharacterConfig(model);
    setSelectedCharacter((prev) => (prev.id === model.id ? nextChar : prev));
    if (authUser) {
      void saveUserCustomModel(authUser.uid, model).catch(() => {});
    }
  };

  const handleDeleteCustomModel = (modelId: string) => {
    void deleteCustomRigModel(modelId);
    if (authUser) {
      void deleteUserCustomModel(authUser.uid, modelId).catch(() => {});
    }
    setCustomModels((prev) => {
      const next = prev.filter((m) => m.id !== modelId);
      setRegisteredCustomCharacters(next);
      return next;
    });
    if (selectedCharacter.id === modelId) {
      setSelectedCharacter(CHARACTERS[0]);
      setSelectedReaction(CHARACTERS[0].defaultReaction ?? CHARACTERS[0].emotion);
    }
  };

  const handleSaveScenePreset = async (preset: ScenePresetRecord) => {
    const owned: ScenePresetRecord = {
      ...preset,
      ownerId: authUser?.uid || preset.ownerId || 'guest',
      updatedAtMs: Date.now(),
    };
    setScenePresets((prev) => {
      const next = [owned, ...prev.filter((p) => p.id !== owned.id)].slice(0, 30);
      saveLocalScenePresets(next);
      return next;
    });
    if (authUser) {
      await saveUserScenePreset(authUser.uid, owned).catch(() => {});
    }
  };

  const handleDeleteScenePreset = (presetId: string) => {
    setScenePresets((prev) => {
      const next = prev.filter((p) => p.id !== presetId);
      saveLocalScenePresets(next);
      return next;
    });
    if (authUser) {
      void deleteUserScenePreset(authUser.uid, presetId).catch(() => {});
    }
  };

  const handleOpenScenePresetInStudio = (preset: ScenePresetRecord) => {
    const char = getCharacterById(preset.characterId);
    setSelectedCharacter(char);
    setSelectedReaction(preset.reaction);
    setPresetToLoad(preset);
    navigateTo('studio');
  };

  const currentPlanId = wallet?.accountTier === 'paid' ? 'premium' : userProfile?.plan ?? 'free';
  const activePlan =
    SUBSCRIPTION_PLANS.find((p) => p.id === currentPlanId) ?? SUBSCRIPTION_PLANS[0];

  return (
    <ErrorBoundary>
      <div className="flex min-h-screen flex-col overflow-x-clip bg-[#F7F8FC] text-[#0F172A] transition-colors dark:bg-[#0B1020] dark:text-[#F8FAFC]">
        {/* Premium Responsive Top Navigation Bar (Preserves Exact Official TALK3D Logo) */}
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0B1020]/90">
          <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:h-16 sm:gap-5 sm:px-6 lg:gap-8 lg:px-8">
            {/* Zone 1: Mobile Menu Trigger + Unmodified Official TALK3D Logo */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 md:hidden dark:text-slate-200 dark:hover:bg-slate-800/70"
              >
                <Menu className="h-5 w-5" />
              </button>
              <a
                href={getPathForPage('home')}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  navigateTo('home');
                }}
                className="inline-flex items-center whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7C3AED]"
              >
                <Talk3dLogo size="md" />
              </a>
            </div>

            {/* Zone 2: Clean Single-Line Laptop/Desktop Nav Links */}
            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-1 lg:gap-2 text-sm font-medium text-slate-600 dark:text-slate-300"
            >
              {(
                [
                  { id: 'home', label: 'Home' },
                  { id: 'studio', label: 'Studio' },
                  { id: 'story', label: 'Story' },
                  { id: 'dashboard', label: 'My Creations' },
                  { id: 'plans', label: 'Pricing' },
                ] as const
              ).map((item) => {
                const active = !showCharacterCreator && page === item.id;
                return (
                  <a
                    key={item.id}
                    href={getPathForPage(item.id)}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      navigateTo(item.id);
                    }}
                    className={`rounded-xl px-3 py-1.5 transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#7C3AED] font-semibold text-white shadow-sm'
                        : 'hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800/70 dark:hover:text-white'
                    }`}
                  >
                    {item.label}
                  </a>
                );
              })}
              <a
                href="#character-customizer"
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  openCharacterCreator('existing');
                }}
                className={`rounded-xl px-3 py-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  showCharacterCreator
                    ? 'bg-[#7C3AED] font-semibold text-white shadow-sm'
                    : 'hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800/70 dark:hover:text-white'
                }`}
              >
                Characters
              </a>
            </nav>

            {/* Zone 3: Wallet, Notifications, Profile & Sign In */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <div className="hidden sm:block">
                <CreditWalletChip
                  wallet={wallet}
                  loading={walletLoading}
                  onClick={() => navigateTo('plans')}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setDashboardInitialTab('settings');
                  navigateTo('dashboard', 'notifications-settings');
                }}
                aria-label="Notifications"
                title="Notifications & Account"
                className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700/80 dark:bg-[#131B31] dark:text-slate-200 dark:hover:bg-[#18223D]"
              >
                <Bell className="h-4 w-4" />
              </button>
              {authUser ? (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => navigateTo('dashboard')}
                    title={userProfile?.displayName || authUser.displayName || 'Account'}
                    aria-label="Account Dashboard"
                    className="inline-flex min-h-[36px] sm:min-h-[40px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 sm:px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700/80 dark:bg-[#131B31] dark:text-slate-100 dark:hover:bg-[#18223D]"
                  >
                    <UserIcon className="h-4 w-4 sm:h-3.5 sm:w-3.5 text-[#7C3AED] dark:text-[#A78BFA] shrink-0" />
                    <span className="hidden max-w-[88px] truncate lg:inline">
                      {userProfile?.displayName || authUser.displayName || 'Account'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    title="Logout"
                    aria-label="Logout"
                    className="hidden sm:inline-flex min-h-[36px] sm:min-h-[40px] items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-2.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 whitespace-nowrap shrink-0 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300 dark:hover:bg-red-500/25"
                  >
                    <LogOut className="h-3.5 w-3.5 shrink-0" />
                    <span className="hidden lg:inline">Logout</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="t3d-btn-primary inline-flex min-h-[36px] sm:min-h-[40px] items-center gap-1.5 rounded-xl px-3 sm:px-4 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Sign In
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Responsive Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex md:hidden">
            <div
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative z-10 flex h-full w-72 max-w-[82vw] flex-col justify-between border-r border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-[#0E1528]">
              <div>
                <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
                  <Talk3dLogo size="md" />
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    aria-label="Close navigation menu"
                    className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <nav className="mt-4 space-y-1 text-sm font-medium">
                  {(
                    [
                      { id: 'home', label: 'Home' },
                      { id: 'studio', label: 'Voice Studio' },
                      { id: 'story', label: 'Story Mode' },
                      { id: 'motion-mimic', label: 'Video → 3D Motion' },
                      { id: 'image-to-3d', label: 'Photo → 3D Model' },
                      { id: 'dashboard', label: 'My Creations' },
                      { id: 'plans', label: 'Pricing & Credits' },
                      { id: 'guide', label: 'How to Use' },
                      { id: 'contact', label: 'Contact Support' },
                    ] as const
                  ).map((item) => {
                    const active = !showCharacterCreator && page === item.id;
                    return (
                      <a
                        key={item.id}
                        href={getPathForPage(item.id)}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                          e.preventDefault();
                          navigateTo(item.id);
                        }}
                        className={`flex w-full items-center rounded-xl px-3.5 py-2.5 text-left transition-colors ${
                          active
                            ? 'bg-[#7C3AED] font-semibold text-white'
                            : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        {item.label}
                      </a>
                    );
                  })}
                  <a
                    href="#character-customizer"
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      openCharacterCreator('existing');
                    }}
                    className={`flex w-full items-center rounded-xl px-3.5 py-2.5 text-left transition-colors ${
                      showCharacterCreator
                        ? 'bg-[#7C3AED] font-semibold text-white'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    3D Character Creator
                  </a>
                </nav>
              </div>
              <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <CreditWalletChip
                  wallet={wallet}
                  loading={walletLoading}
                  onClick={() => navigateTo('plans')}
                />
                {authUser ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      handleSignOut();
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 py-2.5 text-xs font-semibold text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300"
                  >
                    <LogOut className="h-4 w-4" />
                    Logout
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      handleSignIn();
                    }}
                    className="t3d-btn-primary flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold"
                  >
                    <LogIn className="h-4 w-4" />
                    Sign in with Google
                  </button>
                )}
              </div>
            </aside>
          </div>
        )}

        {authError && (
          <div className="mx-auto mt-3 max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <span>{authError}</span>
              <button
                type="button"
                onClick={() => setAuthError(null)}
                className="font-semibold underline"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Main Active Screen */}
        <main className="flex-1">
          <Suspense
            fallback={
              <div className="mx-auto flex min-h-[55vh] max-w-7xl flex-col items-center justify-center gap-4 px-4 py-16">
                <Talk3dLogo size="lg" />
                <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 shadow-xs dark:border-slate-800 dark:bg-[#131B31] dark:text-slate-200">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#7C3AED] border-t-transparent" />
                  Loading TALK3D workspace...
                </div>
              </div>
            }
          >
          {showCharacterCreator && (
            <CharacterCreatorView
              initialCharacterId={selectedCharacter?.id}
              initialMode={creatorInitialMode}
              onBack={() => navigateTo(page)}
              onSavedCharactersChange={(specs) => setGeneratedSpecs(specs)}
              onUseCharacterInStudio={(char) => {
                setShowCharacterCreator(false);
                handleStartRecordingForCharacter(char);
              }}
            />
          )}

          {!showCharacterCreator && page === 'home' && (
            <HomeView
              selectedCharacter={selectedCharacter}
              selectedReaction={selectedReaction}
              favoriteIds={favoriteIds}
              recentIds={recentIds}
              customModels={customModels}
              generatedCharacters={generatedCharacters}
              remoteModels={remoteModels}
              remoteModelsConfigured={remoteModelsConfigured}
              syncingRemoteModels={syncingRemoteModels}
              onRefreshRemoteModels={() => void syncRemoteModels(true)}
              isSubscribed={isSubscriptionActive(wallet)}
              onOpenPlans={() => navigateTo('plans')}
              onSelectCharacter={(c) => {
                setSelectedCharacter(c);
                setSelectedReaction(c.defaultReaction ?? c.emotion);
                recordRecentCharacter(c.id);
              }}
              onSelectReaction={setSelectedReaction}
              onStartRecordingForCharacter={handleStartRecordingForCharacter}
              onUploadAudioForCharacter={handleUploadAudioForCharacter}
              onStartDuetWithPartner={handleStartDuetWithPartner}
              onToggleFavorite={handleToggleFavorite}
              onOpenImageTo3d={() => navigateTo('image-to-3d')}
              onOpenMotionMimic={() => navigateTo('motion-mimic')}
              onOpenCharacterCreator={(mode = 'existing') => openCharacterCreator(mode)}
              onOpenDemo={() => navigateTo('ai-lip-sync', 'interactive-demo')}
              onOpenTextToVideo={(char) => {
                setStudioInitialSection('tts');
                handleStartRecordingForCharacter(char);
              }}
              onOpenDashboard={() => navigateTo('dashboard')}
              onDeleteCustomModel={handleDeleteCustomModel}
            />
          )}

          {!showCharacterCreator && (
          <>
          {page === 'image-to-3d' && (
            <ImageTo3DWorkspace
              customModels={customModels}
              wallet={wallet}
              onWalletUpdated={(nextWallet) => {
                setWallet(nextWallet);
                void refreshWallet();
              }}
              onOpenPlans={() => navigateTo('plans')}
              onSaveModel={handleSaveCustomModel}
              onUseModelInStudio={(char) => {
                handleStartRecordingForCharacter(char);
              }}
              onDeleteModel={handleDeleteCustomModel}
            />
          )}

          {page === 'studio' && (
            <StudioView
              character={selectedCharacter}
              reaction={selectedReaction}
              onSelectReaction={setSelectedReaction}
              initialProjectToLoad={projectToLoad}
              onClearInitialProject={() => setProjectToLoad(null)}
              initialUploadedAudio={pendingAudioFile}
              onClearInitialUploadedAudio={() => setPendingAudioFile(null)}
              initialPartnerCharacter={pendingPartnerCharacter}
              onClearInitialPartner={() => setPendingPartnerCharacter(null)}
              onSelectCharacter={(c) => {
                setSelectedCharacter(c);
                recordRecentCharacter(c.id);
              }}
              onProjectSaved={handleProjectSaved}
              onVideoExported={handleVideoExported}
              onVideoDownloaded={handleVideoDownloaded}
              userUid={authUser?.uid ?? null}
              userDisplayName={userProfile?.displayName || authUser?.displayName || ''}
              maxRecordingSec={activePlan.maxRecordingSec}
              wallet={wallet}
              onWalletUpdated={(nextWallet) => {
                setWallet(nextWallet);
                void refreshWallet();
              }}
              onOpenPlans={() => navigateTo('plans')}
              onSubmitFeedback={handleSubmitFeedback}
              onOpenFeedbackPage={() => navigateTo('feedback')}
              customModels={customModels}
              remoteModels={remoteModels}
              onSaveCustomModel={handleSaveCustomModel}
              onDeleteCustomModel={handleDeleteCustomModel}
              scenePresets={scenePresets}
              initialPresetToLoad={presetToLoad}
              onClearInitialPreset={() => setPresetToLoad(null)}
              onSaveScenePreset={handleSaveScenePreset}
              onDeleteScenePreset={handleDeleteScenePreset}
              initialOpenSection={studioInitialSection}
              onClearInitialOpenSection={() => setStudioInitialSection(null)}
            />
          )}

          {page === 'story' && (
            <StoryModeView
              customModels={customModels}
              remoteModels={remoteModels}
              wallet={wallet}
              onWalletUpdated={(nextWallet) => {
                setWallet(nextWallet);
                void refreshWallet();
              }}
              onOpenPlans={() => navigateTo('plans')}
            />
          )}

          {page === 'motion-mimic' && (
            <MotionMimicView
              customModels={customModels}
              remoteModels={remoteModels}
              wallet={wallet}
              onOpenPlans={() => navigateTo('plans')}
              onOpenStudio={(char) => handleStartRecordingForCharacter(char)}
            />
          )}

          {page === 'dashboard' && (
            <DashboardView
              userProfile={userProfile}
              isSignedIn={Boolean(authUser)}
              wallet={wallet}
              walletLoading={walletLoading}
              walletError={walletError}
              walletTransactions={walletTransactions}
              projects={projects}
              scenePresets={scenePresets}
              favoriteIds={favoriteIds}
              recentIds={recentIds}
              remoteModels={remoteModels}
              exportCount={exportCount}
              onSignIn={handleSignIn}
              onSignOut={handleSignOut}
              onOpenPlans={() => navigateTo('plans')}
              onRefreshWallet={refreshWallet}
              onUpdateDisplayName={async (name) => {
                if (!authUser) return;
                await updateUserDisplayName(authUser.uid, name);
                setUserProfile((prev) => (prev ? { ...prev, displayName: name } : prev));
              }}
              onOpenProjectInStudio={handleOpenProjectInStudio}
              onDeleteProject={handleDeleteProject}
              onOpenScenePresetInStudio={handleOpenScenePresetInStudio}
              onDeleteScenePreset={handleDeleteScenePreset}
              onSelectCharacterForStudio={handleStartRecordingForCharacter}
              onToggleFavorite={handleToggleFavorite}
              notificationStatus={notifStatus}
              notificationPermission={notifPermission}
              notificationBusy={notifBusy}
              notificationMessage={notifMessage}
              onToggleDailyNotifications={handleToggleDailyNotifications}
              onSendTestNotification={handleSendTestNotification}
              themePreference={themePreference}
              onChangeThemePreference={setThemePreference}
              initialTab={dashboardInitialTab}
              onClearInitialTab={() => setDashboardInitialTab(null)}
            />
          )}

          {page === 'plans' && (
            <PlansView
              wallet={wallet}
              walletLoading={walletLoading}
              walletError={walletError}
              plansConfig={plansConfig}
              isSignedIn={Boolean(authUser)}
              userEmail={authUser?.email || userProfile?.email || ''}
              userDisplayName={userProfile?.displayName || authUser?.displayName || ''}
              onSignIn={handleSignIn}
              onWalletUpdated={setWallet}
              onRefreshWallet={refreshWallet}
              onStartCreating={() => navigateTo('studio')}
            />
          )}

          {page === 'guide' && (
            <HowToUseView
              onOpenStudio={() => navigateTo('studio')}
              onBrowseCharacters={() => navigateTo('home')}
              onOpenFaq={() => navigateTo('faq')}
              onOpenContact={() => navigateTo('contact')}
            />
          )}

          {page === 'feedback' && (
            <FeedbackView
              feedbackList={feedbackList}
              defaultAuthorName={userProfile?.displayName || authUser?.displayName || ''}
              isSignedIn={Boolean(authUser)}
              onSubmitFeedback={handleSubmitFeedback}
              onOpenStudio={() => navigateTo('studio')}
              onOpenContact={() => navigateTo('contact')}
            />
          )}

          {page === 'contact' && (
            <ContactView
              onOpenGuide={() => navigateTo('guide')}
              onOpenFaq={() => navigateTo('faq')}
            />
          )}

          {page === 'about' && (
            <AboutView
              onOpenStudio={() => navigateTo('studio')}
              onOpenContact={() => navigateTo('contact')}
            />
          )}

          {page === 'faq' && (
            <FaqView
              onOpenContact={() => navigateTo('contact')}
              onOpenGuide={() => navigateTo('guide')}
            />
          )}

          {page === 'ai-talking-avatar' && (
            <AiTalkingAvatarView
              onNavigate={navigateTo}
              onLaunchCharacterInStudio={handleStartRecordingForCharacter}
            />
          )}

          {page === '3d-character-studio' && (
            <CharacterStudioSeoView
              onNavigate={navigateTo}
              onLaunchCharacterInStudio={handleStartRecordingForCharacter}
            />
          )}

          {page === 'talking-animal-characters' && (
            <TalkingAnimalCharactersView
              onNavigate={navigateTo}
              onLaunchCharacterInStudio={handleStartRecordingForCharacter}
            />
          )}

          {page === 'ai-lip-sync' && (
            <AiLipSyncSeoView
              onNavigate={navigateTo}
              onLaunchCharacterInStudio={handleStartRecordingForCharacter}
            />
          )}

          {page === 'text-to-talking-avatar' && (
            <TextToTalkingAvatarView
              onNavigate={navigateTo}
              onLaunchCharacterInStudio={handleStartRecordingForCharacter}
            />
          )}

          {page === 'comparisons' && (
            <ComparisonsView
              onNavigate={navigateTo}
              onLaunchCharacterInStudio={handleStartRecordingForCharacter}
            />
          )}

          {page === 'privacy' && (
            <PrivacyPolicyView onOpenContact={() => navigateTo('contact')} />
          )}

          {page === 'terms' && (
            <TermsOfServiceView onOpenContact={() => navigateTo('contact')} />
          )}

          {page === 'refund-policy' && (
            <RefundPolicyView onOpenContact={() => navigateTo('contact')} />
          )}

          {page === 'shipping-policy' && (
            <ShippingPolicyView onOpenContact={() => navigateTo('contact')} />
          )}

          {page === 'not-found' && (
            <NotFoundView missingPath={currentPath} onNavigate={navigateTo} />
          )}
          </>
          )}
          </Suspense>
        </main>

        {/* Clean Responsive Footer with Unmodified Official TALK3D Logo */}
        <footer className="border-t border-slate-200 bg-white pt-10 pb-24 transition-colors md:py-10 dark:border-slate-800/80 dark:bg-[#0D1326]">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-5">
              <div className="sm:col-span-2 lg:col-span-2">
                <a
                  href={getPathForPage('home')}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    navigateTo('home');
                  }}
                  className="inline-flex items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7C3AED]"
                >
                  <Talk3dLogo size="md" />
                </a>
                <p className="mt-2.5 max-w-md text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {APP_CONFIG.APP_TAGLINE}. Create 3D talking avatar &amp; 2-model duet videos with
                  synchronized lip movement directly in your browser.
                </p>
                <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">
                  Support Gmail:{' '}
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="font-semibold text-[#7C3AED] hover:underline dark:text-[#A78BFA]"
                  >
                    {SUPPORT_EMAIL}
                  </a>
                  {' · '}
                  <a
                    href={`mailto:${SUPPORT_EMAIL_SECONDARY}`}
                    className="font-semibold text-[#7C3AED] hover:underline dark:text-[#A78BFA]"
                  >
                    {SUPPORT_EMAIL_SECONDARY}
                  </a>
                </p>
              </div>

              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">Features</p>
                <ul className="mt-3 space-y-2 text-xs text-slate-600 dark:text-slate-400">
                  {(
                    [
                      { id: 'ai-talking-avatar', label: 'AI Talking Avatar' },
                      { id: 'text-to-talking-avatar', label: 'Text to Talking Avatar' },
                      { id: '3d-character-studio', label: '3D Character Studio' },
                      { id: 'talking-animal-characters', label: 'Talking Animal Characters' },
                      { id: 'ai-lip-sync', label: 'Real-Time 3D Lip Sync' },
                      { id: 'image-to-3d', label: 'Image → 3D Auto-Rig' },
                      { id: 'motion-mimic', label: 'Video → 3D Motion Mimic' },
                    ] as const
                  ).map((link) => (
                    <li key={link.id}>
                      <a
                        href={getPathForPage(link.id)}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                          e.preventDefault();
                          navigateTo(link.id);
                        }}
                        className="hover:text-slate-900 hover:underline dark:hover:text-white"
                      >
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">Studio &amp; Guide</p>
                <ul className="mt-3 space-y-2 text-xs text-slate-600 dark:text-slate-400">
                  {(
                    [
                      { id: 'home', label: `3D Characters (${CHARACTERS.length})` },
                      { id: 'studio', label: 'Voice & Duet Studio' },
                      { id: 'story', label: 'Story Mode (Vehicles & Sets)' },
                      { id: 'comparisons', label: 'TALK3D Comparisons' },
                      { id: 'guide', label: 'How to Use · पूरा गाइड' },
                      { id: 'plans', label: 'Subscription Plans' },
                      { id: 'dashboard', label: 'My Creations' },
                    ] as const
                  ).map((link) => (
                    <li key={link.id}>
                      <a
                        href={getPathForPage(link.id)}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                          e.preventDefault();
                          navigateTo(link.id);
                        }}
                        className="hover:text-slate-900 hover:underline dark:hover:text-white"
                      >
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">Help &amp; Legal</p>
                <ul className="mt-3 space-y-2 text-xs text-slate-600 dark:text-slate-400">
                  {(
                    [
                      { id: 'feedback', label: 'Feedback · फीडबैक दें' },
                      { id: 'contact', label: 'Contact Us · संपर्क करें' },
                      { id: 'faq', label: 'FAQ · सवाल-जवाब' },
                      { id: 'about', label: 'About TALK3D' },
                      { id: 'privacy', label: 'Privacy Policy' },
                      { id: 'terms', label: 'Terms of Service' },
                      { id: 'refund-policy', label: 'Refund & Cancellation' },
                      { id: 'shipping-policy', label: 'Digital Delivery Policy' },
                    ] as const
                  ).map((link) => (
                    <li key={link.id}>
                      <a
                        href={getPathForPage(link.id)}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                          e.preventDefault();
                          navigateTo(link.id);
                        }}
                        className="hover:text-slate-900 hover:underline dark:hover:text-white"
                      >
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="mt-8 flex flex-col items-start justify-between gap-2 border-t border-slate-200/80 pt-5 text-[11px] text-slate-500 sm:flex-row sm:items-center dark:border-slate-800 dark:text-slate-400">
              <span>© {new Date().getFullYear()} {APP_CONFIG.APP_NAME}. All rights reserved.</span>
              <span>
                Contact:{' '}
                <a href={`mailto:${SUPPORT_EMAIL}`} className="hover:text-slate-900 hover:underline dark:hover:text-white">
                  {SUPPORT_EMAIL}
                </a>{' '}
                ·{' '}
                <a href={`mailto:${SUPPORT_EMAIL_SECONDARY}`} className="hover:text-slate-900 hover:underline dark:hover:text-white">
                  {SUPPORT_EMAIL_SECONDARY}
                </a>{' '}
                ·{' '}
                <a href={SUPPORT_PHONE_HREF} className="hover:text-slate-900 hover:underline dark:hover:text-white">
                  {SUPPORT_PHONE}
                </a>
              </span>
            </div>
          </div>
        </footer>

        {/* Compact Mobile Bottom Tab Bar (Matches Reference Layout, <= 15% Viewport Height) */}
        <nav
          aria-label="Mobile navigation"
          className="fixed right-0 bottom-0 left-0 z-30 border-t border-slate-200/90 bg-white/95 backdrop-blur-md pb-safe md:hidden dark:border-slate-800 dark:bg-[#0B1020]/95"
        >
          <div className="grid h-14 grid-cols-5 items-center">
            <button
              type="button"
              onClick={() => navigateTo('home')}
              className={`flex h-full min-w-0 flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-semibold transition-colors ${
                !showCharacterCreator && page === 'home'
                  ? 'text-[#7C3AED] dark:text-[#A78BFA]'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Home className="h-5 w-5 shrink-0" />
              <span className="truncate">Home</span>
            </button>
            <button
              type="button"
              onClick={() => navigateTo('studio')}
              className={`flex h-full min-w-0 flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-semibold transition-colors ${
                !showCharacterCreator && page === 'studio'
                  ? 'text-[#7C3AED] dark:text-[#A78BFA]'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Mic className="h-5 w-5 shrink-0" />
              <span className="truncate">Studio</span>
            </button>
            <div className="flex items-center justify-center">
              <button
                type="button"
                onClick={() => openCharacterCreator('create')}
                aria-label="Create 3D Character"
                className="t3d-btn-primary -mt-3 flex h-11 w-11 items-center justify-center rounded-full shadow-lg"
              >
                <Plus className="h-5 w-5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => navigateTo('home', 'character-library')}
              className="flex h-full min-w-0 flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-semibold text-slate-500 transition-colors dark:text-slate-400"
            >
              <Users className="h-5 w-5 shrink-0" />
              <span className="truncate">Characters</span>
            </button>
            <button
              type="button"
              onClick={() => navigateTo('dashboard')}
              className={`flex h-full min-w-0 flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-semibold transition-colors ${
                !showCharacterCreator && page === 'dashboard'
                  ? 'text-[#7C3AED] dark:text-[#A78BFA]'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <UserIcon className="h-5 w-5 shrink-0" />
              <span className="truncate">Profile</span>
            </button>
          </div>
        </nav>

        <NotificationPromptModal
          open={showNotifPrompt && !foregroundToast}
          isSignedIn={Boolean(authUser)}
          busy={notifBusy}
          onEnable={() => void handleToggleDailyNotifications(true)}
          onDismiss={handleDismissNotifPrompt}
        />

        {foregroundToast && (
          <div
            role="status"
            className="fixed top-16 right-3 left-3 z-50 mx-auto max-w-sm rounded-2xl border border-slate-200 bg-white p-3.5 shadow-[0_14px_34px_rgba(15,23,42,0.18)] sm:right-5 sm:left-auto dark:border-slate-800 dark:bg-[#131B31]"
          >
            <div className="flex items-start gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#7C3AED]/10 text-[#7C3AED] dark:bg-[#8B5CF6]/20 dark:text-[#C4B5FD]">
                <Bell className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-extrabold text-slate-900 dark:text-white">{foregroundToast.title}</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {foregroundToast.body}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const target = resolvePageFromPath(foregroundToast.url);
                    setForegroundToast(null);
                    navigateTo(target === 'not-found' ? 'home' : target);
                  }}
                  className="mt-1.5 text-[11px] font-bold text-[#7C3AED] hover:underline dark:text-[#A78BFA]"
                >
                  Open now →
                </button>
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => setForegroundToast(null)}
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#18223D] dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
}
