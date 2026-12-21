import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  serverTimestamp,
  increment,
  type Firestore,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type {
  CustomRigModel,
  FeedbackEntry,
  ProjectRecord,
  ScenePresetRecord,
  UserProfileData,
} from './types/talk3d';

let app: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;
let authInstance: Auth | null = null;
let googleProvider: GoogleAuthProvider | null = null;
let initErrorMessage: string | null = null;

try {
  if (!firebaseConfig || !firebaseConfig.projectId || !firebaseConfig.apiKey) {
    throw new Error('Firebase web configuration is incomplete.');
  }
  app = initializeApp(firebaseConfig);
  dbInstance = firebaseConfig.firestoreDatabaseId
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app);
  authInstance = getAuth(app);
  googleProvider = new GoogleAuthProvider();
} catch (err) {
  initErrorMessage =
    err instanceof Error
      ? `Cloud sync unavailable (${err.message}). Running in local guest mode.`
      : 'Cloud sync unavailable. Running in local guest mode.';
  console.error('[firebase] Safe initialization fallback:', initErrorMessage);
}

export const db = dbInstance;
export const auth = authInstance;
export const isFirebaseReady = Boolean(app && dbInstance && authInstance);
export const firebaseInitError = initErrorMessage;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Startup connectivity validation (deferred so it never competes with initial mobile page load)
async function testConnection() {
  if (!db) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('[firebase] Client is offline — using local device storage.');
    }
  }
}
if (typeof window !== 'undefined') {
  window.setTimeout(() => {
    void testConnection();
  }, 4500);
}

export function subscribeToAuth(cb: (user: User | null) => void): () => void {
  if (!auth) {
    cb(null);
    return () => {};
  }
  try {
    return onAuthStateChanged(auth, cb);
  } catch (err) {
    console.error('[firebase] Auth listener failed:', err);
    cb(null);
    return () => {};
  }
}

export async function signInWithGoogle(): Promise<User> {
  if (!auth || !googleProvider) {
    throw new Error(
      'Cloud sign-in is unavailable in this environment. All 3D recording and export features work in Guest Mode.'
    );
  }
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        `This server host (${window.location.hostname}) is not yet added to Firebase Authorized Domains. Add it in Firebase Console → Authentication → Settings → Authorized domains, or continue in Guest Mode.`
      );
    }
    throw err;
  }
}

export async function signOutUser(): Promise<void> {
  if (!auth) return;
  await firebaseSignOut(auth);
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 64);
  return cleaned.length > 0 && VALID_ID_REGEX.test(cleaned) ? cleaned : `id-${Date.now()}`;
}

function clampString(val: string | null | undefined, maxLen: number): string {
  return (val ?? '').trim().slice(0, maxLen);
}

export async function ensureUserProfile(user: User): Promise<UserProfileData> {
  if (!db) {
    return {
      uid: user.uid,
      displayName: user.displayName || 'Creator',
      email: user.email || '',
      photoURL: user.photoURL || undefined,
      plan: 'free',
      exportCount: 0,
      favoriteCharacterIds: [],
      recentCharacterIds: [],
    };
  }
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: user.uid,
        displayName: String(data.displayName || user.displayName || 'Creator'),
        email: String(data.email || user.email || ''),
        photoURL: data.photoURL ? String(data.photoURL) : user.photoURL || undefined,
        plan: data.plan === 'premium' ? 'premium' : 'free',
        exportCount: Number(data.exportCount || 0),
        favoriteCharacterIds: Array.isArray(data.favoriteCharacterIds)
          ? data.favoriteCharacterIds.map(String).slice(0, 20)
          : [],
        recentCharacterIds: Array.isArray(data.recentCharacterIds)
          ? data.recentCharacterIds.map(String).slice(0, 10)
          : [],
      };
    }

    const payload: Record<string, unknown> = {
      uid: user.uid,
      displayName: clampString(user.displayName || 'Creator', 100) || 'Creator',
      email: clampString(user.email || '', 200),
      plan: 'free',
      exportCount: 0,
      favoriteCharacterIds: [],
      recentCharacterIds: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (user.photoURL) {
      payload.photoURL = clampString(user.photoURL, 500);
    }

    await setDoc(ref, payload);
    return {
      uid: user.uid,
      displayName: String(payload.displayName),
      email: String(payload.email),
      photoURL: user.photoURL || undefined,
      plan: 'free',
      exportCount: 0,
      favoriteCharacterIds: [],
      recentCharacterIds: [],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserFavorites(uid: string, favoriteCharacterIds: string[]): Promise<void> {
  if (!db) return;
  const path = `users/${uid}`;
  try {
    const safeList = favoriteCharacterIds.map((id) => sanitizeId(id)).slice(0, 20);
    await updateDoc(doc(db, 'users', uid), {
      favoriteCharacterIds: safeList,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserRecents(uid: string, recentCharacterIds: string[]): Promise<void> {
  if (!db) return;
  const path = `users/${uid}`;
  try {
    const safeList = recentCharacterIds.map((id) => sanitizeId(id)).slice(0, 10);
    await updateDoc(doc(db, 'users', uid), {
      recentCharacterIds: safeList,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function incrementUserExports(uid: string): Promise<void> {
  if (!db) return;
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      exportCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserDisplayName(uid: string, displayName: string): Promise<void> {
  if (!db) return;
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: clampString(displayName, 100) || 'Creator',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listUserProjects(uid: string): Promise<ProjectRecord[]> {
  if (!db) return [];
  const path = `users/${uid}/projects`;
  try {
    const q = query(
      collection(db, 'users', uid, 'projects'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const createdTs = data.createdAt as Timestamp | undefined;
      const updatedTs = data.updatedAt as Timestamp | undefined;
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        title: String(data.title || 'Untitled Clip'),
        characterId: String(data.characterId),
        emotion: data.emotion,
        durationSec: Number(data.durationSec || 0),
        aspectRatio: data.aspectRatio || '9:16',
        backgroundId: String(data.backgroundId || 'cartoon-studio'),
        transcript: String(data.transcript || ''),
        format: data.format || 'mp4',
        exported: Boolean(data.exported),
        downloaded: Boolean(data.downloaded),
        createdAtMs: createdTs?.toMillis ? createdTs.toMillis() : Date.now(),
        updatedAtMs: updatedTs?.toMillis ? updatedTs.toMillis() : Date.now(),
      } as ProjectRecord;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveUserProject(uid: string, project: ProjectRecord): Promise<void> {
  if (!db) return;
  const safeProjectId = sanitizeId(project.id);
  const path = `users/${uid}/projects/${safeProjectId}`;
  const ref = doc(db, 'users', uid, 'projects', safeProjectId);
  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        title: clampString(project.title, 120) || 'Talk3D Clip',
        characterId: sanitizeId(project.characterId),
        emotion: project.emotion,
        durationSec: Math.max(0, Math.min(120, Number(project.durationSec) || 0)),
        aspectRatio: project.aspectRatio,
        backgroundId: sanitizeId(project.backgroundId),
        transcript: clampString(project.transcript, 2000),
        format: project.format,
        exported: Boolean(project.exported),
        downloaded: Boolean(project.downloaded),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        exported: Boolean(project.exported),
        downloaded: Boolean(project.downloaded),
        format: project.format,
        aspectRatio: project.aspectRatio,
        backgroundId: sanitizeId(project.backgroundId),
        transcript: clampString(project.transcript, 2000),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteUserProject(uid: string, projectId: string): Promise<void> {
  if (!db) return;
  const safeProjectId = sanitizeId(projectId);
  const path = `users/${uid}/projects/${safeProjectId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'projects', safeProjectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listUserFeedback(uid: string): Promise<FeedbackEntry[]> {
  if (!db) return [];
  const path = `users/${uid}/feedback`;
  try {
    const q = query(
      collection(db, 'users', uid, 'feedback'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const createdTs = data.createdAt as Timestamp | undefined;
      return {
        id: d.id,
        ownerId: String(data.ownerId || uid),
        rating: Math.max(1, Math.min(5, Number(data.rating || 5))),
        category: data.category || 'praise',
        authorName: String(data.authorName || ''),
        message: String(data.message || ''),
        quickTags: Array.isArray(data.quickTags)
          ? data.quickTags.map(String).slice(0, 6)
          : [],
        source: data.source === 'post-export' ? 'post-export' : 'page',
        projectTitle: String(data.projectTitle || ''),
        characterName: String(data.characterName || ''),
        createdAtMs: createdTs?.toMillis ? createdTs.toMillis() : Date.now(),
      } as FeedbackEntry;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveUserFeedback(uid: string, entry: FeedbackEntry): Promise<void> {
  if (!db) return;
  const safeFeedbackId = sanitizeId(entry.id);
  const path = `users/${uid}/feedback/${safeFeedbackId}`;
  const ref = doc(db, 'users', uid, 'feedback', safeFeedbackId);
  try {
    const safeTags = (entry.quickTags || [])
      .map((t) => clampString(t, 64))
      .filter(Boolean)
      .slice(0, 6);
    await setDoc(ref, {
      ownerId: uid,
      rating: Math.max(1, Math.min(5, Math.round(Number(entry.rating) || 5))),
      category: entry.category,
      authorName: clampString(entry.authorName, 80),
      message: clampString(entry.message, 1000),
      quickTags: safeTags,
      source: entry.source === 'post-export' ? 'post-export' : 'page',
      projectTitle: clampString(entry.projectTitle, 120),
      characterName: clampString(entry.characterName, 80),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteUserFeedback(uid: string, feedbackId: string): Promise<void> {
  if (!db) return;
  const safeFeedbackId = sanitizeId(feedbackId);
  const path = `users/${uid}/feedback/${safeFeedbackId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'feedback', safeFeedbackId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listPublicFeedback(): Promise<FeedbackEntry[]> {
  if (!db) return [];
  const path = 'publicFeedback';
  try {
    const q = query(
      collection(db, 'publicFeedback'),
      where('isPublic', '==', true),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        const createdTs = data.createdAt as Timestamp | undefined;
        return {
          id: d.id,
          ownerId: String(data.ownerId || ''),
          rating: Math.max(1, Math.min(5, Number(data.rating || 5))),
          category: data.category || 'praise',
          authorName: String(data.authorName || 'Creator'),
          message: String(data.message || ''),
          quickTags: Array.isArray(data.quickTags)
            ? data.quickTags.map(String).slice(0, 6)
            : [],
          source: 'page',
          projectTitle: '',
          characterName: '',
          createdAtMs: createdTs?.toMillis ? createdTs.toMillis() : Date.now(),
        } as FeedbackEntry;
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    console.warn('[firebase] Could not load public feedback:', error);
    return [];
  }
}

export async function savePublicFeedback(uid: string, entry: FeedbackEntry): Promise<void> {
  if (!db) return;
  const safeFeedbackId = sanitizeId(entry.id);
  const path = `publicFeedback/${safeFeedbackId}`;
  const ref = doc(db, 'publicFeedback', safeFeedbackId);
  try {
    const safeTags = (entry.quickTags || [])
      .map((t) => clampString(t, 64))
      .filter(Boolean)
      .slice(0, 6);
    await setDoc(ref, {
      ownerId: uid,
      rating: Math.max(1, Math.min(5, Math.round(Number(entry.rating) || 5))),
      category: entry.category,
      authorName: clampString(entry.authorName, 80) || 'Creator',
      message: clampString(entry.message, 1000),
      quickTags: safeTags,
      isPublic: true,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

async function compactDataUrlForCloud(
  dataUrl: string,
  maxBytes: number,
  maxDim = 420
): Promise<string> {
  if (!dataUrl || dataUrl.length <= maxBytes) return dataUrl;
  if (typeof document === 'undefined') return dataUrl.slice(0, maxBytes);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load failed'));
      el.src = dataUrl;
    });
    const scale = Math.min(1, maxDim / Math.max(1, img.width, img.height));
    const w = Math.max(32, Math.round(img.width * scale));
    const h = Math.max(32, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return dataUrl.slice(0, maxBytes);
    ctx.drawImage(img, 0, 0, w, h);

    // Prefer transparent PNG first if small enough, else compact JPEG
    const png = canvas.toDataURL('image/png');
    if (png.length <= maxBytes) {
      canvas.width = 0;
      canvas.height = 0;
      return png;
    }
    const jpg = canvas.toDataURL('image/jpeg', 0.78);
    canvas.width = 0;
    canvas.height = 0;
    if (jpg.length <= maxBytes) return jpg;
    return jpg.slice(0, maxBytes);
  } catch {
    return dataUrl.slice(0, maxBytes);
  }
}

export async function listUserScenePresets(uid: string): Promise<ScenePresetRecord[]> {
  if (!db) return [];
  const path = `users/${uid}/scenePresets`;
  try {
    const q = query(
      collection(db, 'users', uid, 'scenePresets'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const createdTs = data.createdAt as Timestamp | undefined;
      const updatedTs = data.updatedAt as Timestamp | undefined;
      return {
        id: d.id,
        ownerId: String(data.ownerId || uid),
        name: String(data.name || 'Saved Scene'),
        characterId: String(data.characterId || 'raja-rooster'),
        reaction: data.reaction || 'funny',
        action: data.action || 'stand',
        prop: data.prop || 'none',
        cameraShot: data.cameraShot || 'medium',
        backgroundId: String(data.backgroundId || 'cartoon-studio'),
        musicMood: data.musicMood || 'none',
        voiceEffect: data.voiceEffect || 'original',
        cameraFx: {
          colorFilter: data.colorFilter || 'none',
          particleEffect: data.particleEffect || 'none',
          cameraShake: Boolean(data.cameraShake),
          punchZoom: Boolean(data.punchZoom),
        },
        viralOverlay: {
          mode: data.overlayMode || 'none',
          headline: String(data.overlayHeadline || ''),
        },
        appearanceOverride: data.appearanceOverride || undefined,
        duetEnabled: Boolean(data.duetEnabled),
        partnerCharacterId: String(data.partnerCharacterId || 'kitty-cat'),
        createdAtMs: createdTs?.toMillis ? createdTs.toMillis() : Date.now(),
        updatedAtMs: updatedTs?.toMillis ? updatedTs.toMillis() : Date.now(),
      } as ScenePresetRecord;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveUserScenePreset(
  uid: string,
  preset: ScenePresetRecord
): Promise<void> {
  if (!db) return;
  const safeId = sanitizeId(preset.id);
  const path = `users/${uid}/scenePresets/${safeId}`;
  const ref = doc(db, 'users', uid, 'scenePresets', safeId);
  try {
    const existingSnap = await getDoc(ref);
    const cleanOverride = preset.appearanceOverride
      ? Object.fromEntries(
          Object.entries(preset.appearanceOverride).filter(
            ([, v]) => v !== undefined && v !== ''
          )
        )
      : undefined;

    const baseFields: Record<string, unknown> = {
      name: clampString(preset.name, 80) || 'My Scene',
      characterId: sanitizeId(preset.characterId),
      reaction: preset.reaction,
      action: preset.action,
      prop: preset.prop,
      cameraShot: preset.cameraShot,
      backgroundId: sanitizeId(preset.backgroundId),
      musicMood: preset.musicMood,
      voiceEffect: preset.voiceEffect,
      colorFilter: preset.cameraFx?.colorFilter || 'none',
      particleEffect: preset.cameraFx?.particleEffect || 'none',
      cameraShake: Boolean(preset.cameraFx?.cameraShake),
      punchZoom: Boolean(preset.cameraFx?.punchZoom),
      overlayMode: preset.viralOverlay?.mode || 'none',
      overlayHeadline: clampString(preset.viralOverlay?.headline || '', 140),
      duetEnabled: Boolean(preset.duetEnabled),
      partnerCharacterId: preset.partnerCharacterId
        ? sanitizeId(preset.partnerCharacterId)
        : 'kitty-cat',
      updatedAt: serverTimestamp(),
    };
    if (cleanOverride && Object.keys(cleanOverride).length > 0) {
      baseFields.appearanceOverride = cleanOverride;
    }

    if (!existingSnap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        ...baseFields,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, baseFields);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteUserScenePreset(uid: string, presetId: string): Promise<void> {
  if (!db) return;
  const safeId = sanitizeId(presetId);
  const path = `users/${uid}/scenePresets/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'scenePresets', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listUserCustomModels(uid: string): Promise<CustomRigModel[]> {
  if (!db) return [];
  const path = `users/${uid}/customModels`;
  try {
    const q = query(
      collection(db, 'users', uid, 'customModels'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(24)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const spec = (data.rigSpec || {}) as Record<string, unknown>;
      const cutout = String(data.cutoutImageDataUrl || '');
      const loadedTraits = (spec.traits || {}) as CustomRigModel['traits'];
      return {
        id: d.id,
        name: String(data.name || 'My 3D Model'),
        createdAtMs: Number(data.createdAtMs || Date.now()),
        mode: data.mode === 'photo-3d' ? 'photo-3d' : 'stylized-3d',
        species: data.species === 'animal' ? 'animal' : 'human',
        cutoutImageDataUrl: cutout,
        originalImageDataUrl: cutout,
        faceCropDataUrl: data.faceCropDataUrl ? String(data.faceCropDataUrl) : undefined,
        bgRemovalEnabled: Boolean(data.bgRemovalEnabled),
        bgTolerance: Number(data.bgTolerance ?? 42),
        subjectBox: spec.subjectBox as CustomRigModel['subjectBox'],
        headBox: spec.headBox as CustomRigModel['headBox'],
        mouthSplitY: Number(spec.mouthSplitY ?? 0.65),
        eyeY: Number(spec.eyeY ?? 0.42),
        proportions: spec.proportions as CustomRigModel['proportions'],
        palette: spec.palette as CustomRigModel['palette'],
        traits: loadedTraits,
        realOutfitId: loadedTraits?.detectedRealOutfitId ?? 'default',
        analysisSource: data.analysisSource === 'ai-vision' ? 'ai-vision' : 'local-canvas',
        analysisSummary: String(data.analysisSummary || ''),
      } as CustomRigModel;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveUserCustomModel(uid: string, model: CustomRigModel): Promise<void> {
  if (!db) return;
  const safeId = sanitizeId(model.id);
  const path = `users/${uid}/customModels/${safeId}`;
  const ref = doc(db, 'users', uid, 'customModels', safeId);
  try {
    const compactCutout = await compactDataUrlForCloud(model.cutoutImageDataUrl, 260000, 420);
    const compactFace = model.faceCropDataUrl
      ? await compactDataUrlForCloud(model.faceCropDataUrl, 150000, 280)
      : undefined;

    const mergedTraits = {
      ...model.traits,
      ...(model.realOutfitId ? { detectedRealOutfitId: model.realOutfitId } : {}),
    };
    const rigSpec = {
      subjectBox: model.subjectBox,
      headBox: model.headBox,
      mouthSplitY: model.mouthSplitY,
      eyeY: model.eyeY,
      proportions: model.proportions,
      palette: model.palette,
      traits: mergedTraits,
    };

    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      const payload: Record<string, unknown> = {
        ownerId: uid,
        name: clampString(model.name, 80) || 'My 3D Model',
        mode: model.mode === 'photo-3d' ? 'photo-3d' : 'stylized-3d',
        species: model.species === 'animal' ? 'animal' : 'human',
        cutoutImageDataUrl: compactCutout,
        bgRemovalEnabled: Boolean(model.bgRemovalEnabled),
        bgTolerance: Math.max(0, Math.min(255, Number(model.bgTolerance ?? 42))),
        analysisSource: model.analysisSource === 'ai-vision' ? 'ai-vision' : 'local-canvas',
        analysisSummary: clampString(model.analysisSummary || '', 300),
        createdAtMs: Number(model.createdAtMs || Date.now()),
        rigSpec,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (compactFace) payload.faceCropDataUrl = compactFace;
      await setDoc(ref, payload);
    } else {
      await updateDoc(ref, {
        name: clampString(model.name, 80) || 'My 3D Model',
        rigSpec,
        analysisSummary: clampString(model.analysisSummary || '', 300),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteUserCustomModel(uid: string, modelId: string): Promise<void> {
  if (!db) return;
  const safeId = sanitizeId(modelId);
  const path = `users/${uid}/customModels/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'customModels', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

