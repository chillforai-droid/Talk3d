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
import type { FeedbackEntry, ProjectRecord, UserProfileData } from './types/talk3d';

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

// Startup connectivity validation (single non-blocking probe on boot)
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
void testConnection();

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


