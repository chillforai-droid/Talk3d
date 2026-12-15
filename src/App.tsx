import React, { useEffect, useState } from 'react';
import { Home, Mic, LayoutDashboard, CreditCard, LogIn, User as UserIcon } from 'lucide-react';
import type { User } from 'firebase/auth';
import { APP_CONFIG, CHARACTERS, getCharacterById, SUBSCRIPTION_PLANS } from './config/appConfig';
import type { CharacterConfig, ProjectRecord, ReactionType, UserProfileData } from './types/talk3d';
import {
  deleteUserProject,
  ensureUserProfile,
  firebaseInitError,
  incrementUserExports,
  listUserProjects,
  saveUserProject,
  signInWithGoogle,
  signOutUser,
  subscribeToAuth,
  updateUserDisplayName,
  updateUserFavorites,
  updateUserRecents,
} from './firebase';
import {
  deleteProjectMedia,
  loadLocalExportCount,
  loadLocalFavorites,
  loadLocalProjects,
  loadLocalRecents,
  saveLocalExportCount,
  saveLocalFavorites,
  saveLocalProjects,
  saveLocalRecents,
} from './services/localMediaStore';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomeView } from './components/HomeView';
import { StudioView } from './components/StudioView';
import { DashboardView } from './components/DashboardView';
import { PlansView } from './components/PlansView';

type AppPage = 'home' | 'studio' | 'dashboard' | 'plans';

export default function App() {
  const [page, setPage] = useState<AppPage>('home');
  const [selectedCharacter, setSelectedCharacter] = useState<CharacterConfig>(CHARACTERS[0]); // Raja Rooster default highlight
  const [selectedReaction, setSelectedReaction] = useState<ReactionType>(
    CHARACTERS[0].defaultReaction ?? CHARACTERS[0].emotion
  );
  const [projectToLoad, setProjectToLoad] = useState<ProjectRecord | null>(null);
  const [pendingAudioFile, setPendingAudioFile] = useState<File | null>(null);
  const [pendingPartnerCharacter, setPendingPartnerCharacter] = useState<CharacterConfig | null>(null);

  // Auth & Profile state
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfileData | null>(null);
  const [authError, setAuthError] = useState<string | null>(() => firebaseInitError);

  // Local + Cloud synchronized workspace state
  const [projects, setProjects] = useState<ProjectRecord[]>(() => loadLocalProjects());
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => loadLocalFavorites());
  const [recentIds, setRecentIds] = useState<string[]>(() => loadLocalRecents());
  const [exportCount, setExportCount] = useState<number>(() => loadLocalExportCount());

  // Subscribe to Firebase Auth & sync Firestore profile/projects when signed in
  useEffect(() => {
    const unsub = subscribeToAuth(async (user) => {
      setAuthUser(user);
      if (!user) {
        setUserProfile(null);
        setProjects(loadLocalProjects());
        setFavoriteIds(loadLocalFavorites());
        setRecentIds(loadLocalRecents());
        setExportCount(loadLocalExportCount());
        return;
      }

      try {
        const profile = await ensureUserProfile(user);
        setUserProfile(profile);
        setExportCount(Math.max(profile.exportCount, loadLocalExportCount()));
        if (profile.favoriteCharacterIds.length > 0) {
          setFavoriteIds(profile.favoriteCharacterIds);
        }
        if (profile.recentCharacterIds.length > 0) {
          setRecentIds(profile.recentCharacterIds);
        }

        const cloudProjects = await listUserProjects(user.uid);
        // Merge cloud metadata with any local-only guest items
        const local = loadLocalProjects();
        const byId = new Map<string, ProjectRecord>();
        for (const p of local) byId.set(p.id, p);
        for (const p of cloudProjects) byId.set(p.id, p);
        const merged = Array.from(byId.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
        setProjects(merged);
      } catch (err) {
        console.error('Failed to sync cloud profile:', err);
      }
    });
    return unsub;
  }, []);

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
    setPage('studio');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUploadAudioForCharacter = (char: CharacterConfig, file: File) => {
    setSelectedCharacter(char);
    setSelectedReaction(char.defaultReaction ?? char.emotion);
    recordRecentCharacter(char.id);
    setPendingAudioFile(file);
    setPage('studio');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartDuetWithPartner = (partner: CharacterConfig) => {
    recordRecentCharacter(selectedCharacter.id);
    recordRecentCharacter(partner.id);
    setPendingPartnerCharacter(partner);
    setPage('studio');
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
    setPage('studio');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const currentPlanId = userProfile?.plan ?? 'free';
  const activePlan =
    SUBSCRIPTION_PLANS.find((p) => p.id === currentPlanId) ?? SUBSCRIPTION_PLANS[0];

  return (
    <ErrorBoundary>
      <div className="flex min-h-screen flex-col overflow-x-clip bg-[#F8F9FB] text-slate-900">
        {/* Strict 3-Zone Top Navigation Bar */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
          <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
            {/* Zone 1: Brand Wordmark (single line) */}
            <button
              type="button"
              onClick={() => setPage('home')}
              className="flex items-center gap-2 text-left whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              <svg
                width="26"
                height="26"
                viewBox="0 0 32 32"
                fill="none"
                aria-hidden="true"
                className="shrink-0"
              >
                <rect width="32" height="32" rx="9" fill="#111827" />
                <circle cx="12" cy="13" r="2.2" fill="#FFFFFF" />
                <circle cx="20" cy="13" r="2.2" fill="#FFFFFF" />
                <path
                  d="M10.5 19.5C11.8 22.3 14 23.5 16 23.5C18 23.5 20.2 22.3 21.5 19.5"
                  stroke="#FF4D3D"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
              </svg>
              <span className="font-display text-lg font-extrabold tracking-tight text-slate-900">
                {APP_CONFIG.APP_NAME}
              </span>
            </button>

            {/* Zone 2: Clean Single-Line Nav Links */}
            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
            >
              {(
                [
                  { id: 'home', label: 'Characters' },
                  { id: 'studio', label: 'Studio' },
                  { id: 'dashboard', label: 'Dashboard' },
                  { id: 'plans', label: 'Plans' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPage(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                    page === item.id
                      ? 'font-semibold text-slate-900 underline decoration-[#FF4D3D] decoration-2 underline-offset-8'
                      : 'hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>

            {/* Zone 3: Single Primary Action */}
            <div className="flex items-center shrink-0">
              {authUser ? (
                <button
                  type="button"
                  onClick={() => setPage('dashboard')}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <UserIcon className="h-3.5 w-3.5 text-[#FF4D3D]" />
                  <span className="max-w-[110px] truncate">
                    {userProfile?.displayName || authUser.displayName || 'Account'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Sign In
                </button>
              )}
            </div>
          </div>
        </header>

        {authError && (
          <div className="mx-auto mt-3 max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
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
          {page === 'home' && (
            <HomeView
              selectedCharacter={selectedCharacter}
              selectedReaction={selectedReaction}
              favoriteIds={favoriteIds}
              recentIds={recentIds}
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
              maxRecordingSec={activePlan.maxRecordingSec}
            />
          )}

          {page === 'dashboard' && (
            <DashboardView
              userProfile={userProfile}
              isSignedIn={Boolean(authUser)}
              projects={projects}
              favoriteIds={favoriteIds}
              recentIds={recentIds}
              exportCount={exportCount}
              onSignIn={handleSignIn}
              onSignOut={handleSignOut}
              onUpdateDisplayName={async (name) => {
                if (!authUser) return;
                await updateUserDisplayName(authUser.uid, name);
                setUserProfile((prev) => (prev ? { ...prev, displayName: name } : prev));
              }}
              onOpenProjectInStudio={handleOpenProjectInStudio}
              onDeleteProject={handleDeleteProject}
              onSelectCharacterForStudio={handleStartRecordingForCharacter}
              onToggleFavorite={handleToggleFavorite}
            />
          )}

          {page === 'plans' && (
            <PlansView
              currentPlan={currentPlanId}
              exportCount={exportCount}
              onStartCreating={() => setPage('studio')}
            />
          )}
        </main>

        {/* Quiet Desktop Footer */}
        <footer className="hidden border-t border-slate-200 bg-white py-6 md:block">
          <div className="mx-auto flex max-w-7xl items-center justify-between px-6 text-xs text-slate-500 lg:px-8">
            <span>
              {APP_CONFIG.APP_NAME} · {APP_CONFIG.APP_TAGLINE}
            </span>
            <span>Real-time WebGL 3D Lip Sync &amp; Video Creator</span>
          </div>
        </footer>

        {/* Compact Mobile Bottom Tab Bar (<= 15% combined sticky height cap) */}
        <nav
          aria-label="Mobile navigation"
          className="fixed right-0 bottom-0 left-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-sm pb-safe md:hidden"
        >
          <div className="grid h-14 grid-cols-4 items-center">
            {(
              [
                { id: 'home', label: 'Characters', icon: Home },
                { id: 'studio', label: 'Studio', icon: Mic },
                { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
                { id: 'plans', label: 'Plans', icon: CreditCard },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = page === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPage(item.id)}
                  className={`flex h-full flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
                    active ? 'text-[#FF4D3D]' : 'text-slate-500'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </ErrorBoundary>
  );
}
