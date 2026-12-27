import type { CustomRigModel, FeedbackEntry, ProjectRecord } from '../types/talk3d';

const DB_NAME = 'talk3d_media_store_v1';
const DB_VERSION = 2;
const STORE_MEDIA = 'media_blobs';
const STORE_CUSTOM_MODELS = 'custom_models';

const LS_PROJECTS_KEY = 'talk3d_projects_v1';
const LS_FAVORITES_KEY = 'talk3d_favorites_v1';
const LS_RECENTS_KEY = 'talk3d_recents_v1';
const LS_EXPORT_COUNT_KEY = 'talk3d_export_count_v1';
const LS_FEEDBACK_KEY = 'talk3d_feedback_v1';

interface MediaEntry {
  key: string;
  blob: Blob;
  mimeType: string;
  updatedAt: number;
}

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_MEDIA)) {
        db.createObjectStore(STORE_MEDIA, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_CUSTOM_MODELS)) {
        db.createObjectStore(STORE_CUSTOM_MODELS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open local media store.'));
  });
}

export async function saveCustomRigModel(model: CustomRigModel): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CUSTOM_MODELS, 'readwrite');
      tx.objectStore(STORE_CUSTOM_MODELS).put(model);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn('[localMediaStore] Could not save custom 3D model:', err);
  }
}

export async function loadCustomRigModels(): Promise<CustomRigModel[]> {
  try {
    const db = await openMediaDb();
    const list = await new Promise<CustomRigModel[]>((resolve, reject) => {
      const tx = db.transaction(STORE_CUSTOM_MODELS, 'readonly');
      const req = tx.objectStore(STORE_CUSTOM_MODELS).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as CustomRigModel[]) : []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return list.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
  } catch {
    return [];
  }
}

export async function deleteCustomRigModel(modelId: string): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CUSTOM_MODELS, 'readwrite');
      tx.objectStore(STORE_CUSTOM_MODELS).delete(modelId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Non-fatal cleanup error
  }
}

export async function saveMediaBlob(
  projectId: string,
  kind: 'audio' | 'video',
  blob: Blob
): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA, 'readwrite');
      const store = tx.objectStore(STORE_MEDIA);
      const entry: MediaEntry = {
        key: `${projectId}:${kind}`,
        blob,
        mimeType: blob.type || (kind === 'video' ? 'video/mp4' : 'audio/webm'),
        updatedAt: Date.now(),
      };
      store.put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn('[localMediaStore] Could not persist media blob:', err);
  }
}

export async function loadMediaBlob(
  projectId: string,
  kind: 'audio' | 'video'
): Promise<Blob | null> {
  try {
    const db = await openMediaDb();
    const result = await new Promise<MediaEntry | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA, 'readonly');
      const req = tx.objectStore(STORE_MEDIA).get(`${projectId}:${kind}`);
      req.onsuccess = () => resolve(req.result as MediaEntry | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result?.blob ?? null;
  } catch {
    return null;
  }
}

export async function deleteProjectMedia(projectId: string): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA, 'readwrite');
      const store = tx.objectStore(STORE_MEDIA);
      store.delete(`${projectId}:audio`);
      store.delete(`${projectId}:video`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Non-fatal cleanup error
  }
}

export function loadLocalProjects(): ProjectRecord[] {
  try {
    const raw = localStorage.getItem(LS_PROJECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalProjects(projects: ProjectRecord[]): void {
  try {
    localStorage.setItem(LS_PROJECTS_KEY, JSON.stringify(projects.slice(0, 40)));
  } catch {
    // Quota guard
  }
}

export function loadLocalFavorites(): string[] {
  try {
    const raw = localStorage.getItem(LS_FAVORITES_KEY);
    if (!raw) return ['bongo-funny', 'lumi-love'];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalFavorites(ids: string[]): void {
  try {
    localStorage.setItem(LS_FAVORITES_KEY, JSON.stringify(ids.slice(0, 20)));
  } catch {
    // Ignore
  }
}

export function loadLocalRecents(): string[] {
  try {
    const raw = localStorage.getItem(LS_RECENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalRecents(ids: string[]): void {
  try {
    localStorage.setItem(LS_RECENTS_KEY, JSON.stringify(ids.slice(0, 10)));
  } catch {
    // Ignore
  }
}

export function loadLocalExportCount(): number {
  try {
    return Number(localStorage.getItem(LS_EXPORT_COUNT_KEY) || '0') || 0;
  } catch {
    return 0;
  }
}

export function saveLocalExportCount(count: number): void {
  try {
    localStorage.setItem(LS_EXPORT_COUNT_KEY, String(count));
  } catch {
    // Ignore
  }
}

export function loadLocalFeedback(): FeedbackEntry[] {
  try {
    const raw = localStorage.getItem(LS_FEEDBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalFeedback(entries: FeedbackEntry[]): void {
  try {
    localStorage.setItem(LS_FEEDBACK_KEY, JSON.stringify(entries.slice(0, 50)));
  } catch {
    // Quota guard
  }
}

const LS_SCENE_PRESETS_KEY = 'talk3d_scene_presets_v1';
const LS_CHANNEL_BRANDING_KEY = 'talk3d_channel_branding_v1';

export function loadLocalScenePresets(): import('../types/talk3d').ScenePresetRecord[] {
  try {
    const raw = localStorage.getItem(LS_SCENE_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalScenePresets(
  presets: import('../types/talk3d').ScenePresetRecord[]
): void {
  try {
    localStorage.setItem(LS_SCENE_PRESETS_KEY, JSON.stringify(presets.slice(0, 30)));
  } catch {
    // Quota guard
  }
}

export function loadChannelBranding(): import('../types/talk3d').ChannelBrandingConfig {
  try {
    const raw = localStorage.getItem(LS_CHANNEL_BRANDING_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        removeWatermark: Boolean(parsed.removeWatermark ?? true),
        handleText: typeof parsed.handleText === 'string' ? parsed.handleText.slice(0, 32) : '',
        logoDataUrl: typeof parsed.logoDataUrl === 'string' ? parsed.logoDataUrl : null,
        corner:
          parsed.corner === 'top-left' ||
          parsed.corner === 'top-right' ||
          parsed.corner === 'bottom-left' ||
          parsed.corner === 'bottom-right'
            ? parsed.corner
            : 'bottom-right',
        opacity:
          typeof parsed.opacity === 'number'
            ? Math.max(0.35, Math.min(1, parsed.opacity))
            : 0.92,
      };
    }
  } catch {
    // Fallback
  }
  return {
    removeWatermark: true,
    handleText: '',
    logoDataUrl: null,
    corner: 'bottom-right',
    opacity: 0.92,
  };
}

export function saveChannelBranding(
  branding: import('../types/talk3d').ChannelBrandingConfig
): void {
  try {
    localStorage.setItem(LS_CHANNEL_BRANDING_KEY, JSON.stringify(branding));
  } catch {
    // Quota guard
  }
}

const LS_STORIES_KEY = 'talk3d_stories_v1';

export function loadLocalStories(): import('../types/talk3d').StoryProject[] {
  try {
    const raw = localStorage.getItem(LS_STORIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalStories(
  stories: import('../types/talk3d').StoryProject[]
): void {
  try {
    // Strip huge inline customBgDataUrl if quota exceeded
    localStorage.setItem(LS_STORIES_KEY, JSON.stringify(stories.slice(0, 12)));
  } catch {
    try {
      const compact = stories.slice(0, 6).map((s) => ({
        ...s,
        scenes: s.scenes.map((sc) => ({
          ...sc,
          customBgDataUrl: sc.customBgDataUrl && sc.customBgDataUrl.length < 180_000 ? sc.customBgDataUrl : null,
        })),
      }));
      localStorage.setItem(LS_STORIES_KEY, JSON.stringify(compact));
    } catch {
      // Ignore storage quota failure safely
    }
  }
}

export function deleteLocalStory(
  storyId: string
): import('../types/talk3d').StoryProject[] {
  const remaining = loadLocalStories().filter((s) => s.id !== storyId);
  saveLocalStories(remaining);
  return remaining;
}
