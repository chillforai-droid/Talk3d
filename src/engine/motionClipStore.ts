import type { ExtractedMotionClip } from './motionRetargeter';

const DB_NAME = 'talk3d_motion_clips_v1';
const STORE_NAME = 'clips';
const MAX_SAVED_CLIPS = 12;

function openMotionDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

export async function saveMotionClip(clip: ExtractedMotionClip): Promise<void> {
  if (clip.isDemo) return;
  const db = await openMotionDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put(clip);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });

  // Trim oldest clips beyond MAX_SAVED_CLIPS
  const all = await loadSavedMotionClips();
  if (all.length > MAX_SAVED_CLIPS) {
    const toRemove = all.slice(MAX_SAVED_CLIPS);
    for (const old of toRemove) {
      await deleteMotionClip(old.id);
    }
  }
}

export async function loadSavedMotionClips(): Promise<ExtractedMotionClip[]> {
  const db = await openMotionDb();
  if (!db) return [];

  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const list = (Array.isArray(req.result) ? req.result : []) as ExtractedMotionClip[];
      list.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
      resolve(list);
    };
    req.onerror = () => resolve([]);
  });
}

export async function deleteMotionClip(clipId: string): Promise<void> {
  const db = await openMotionDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(clipId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}
