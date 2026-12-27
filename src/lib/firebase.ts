import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  addDoc,
  setDoc,
  getDoc,
  deleteDoc,
  query,
  where,
  onSnapshot,
  serverTimestamp,
  type Unsubscribe,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { AnalysisResult } from './localAnalyzer';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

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
    providerInfo?: { providerId?: string | null; email?: string | null }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const u = auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid,
      email: u?.email,
      emailVerified: u?.emailVerified,
      isAnonymous: u?.isAnonymous,
      tenantId: u?.tenantId,
      providerInfo:
        u?.providerData?.map((p) => ({ providerId: p.providerId, email: p.email })) || [],
    },
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface SavedAssessment extends AnalysisResult {
  id: string;
  ownerId: string;
  createdAtMs: number;
}

export interface SavedDraft {
  answers: Record<string, number>;
  freeNotes: string;
}

export function checkLocalhostGuard(): boolean {
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return true;
  }
  return false;
}

export function getStandaloneUrl(): string {
  const u = new URL(window.location.href);
  if (u.hostname === '127.0.0.1') u.hostname = 'localhost';
  return u.toString();
}

export function isEmbeddedIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export class SignInFallbackError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export async function signInWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  try {
    const cred = await signInWithPopup(auth, provider);
    return cred.user;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || 'auth/unknown';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request' ||
      code === 'auth/unauthorized-domain'
    ) {
      throw new SignInFallbackError(code, String((err as Error)?.message || code));
    }
    throw err;
  }
}

export async function ensureSignedIn(): Promise<User> {
  if (auth.currentUser) return auth.currentUser;
  return signInWithGoogle();
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export function watchAuth(cb: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, cb);
}

export function subscribeAssessments(
  uid: string,
  onData: (items: SavedAssessment[]) => void,
  onErr: (msg: string) => void,
): Unsubscribe {
  const q = query(collection(db, 'assessments'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const items: SavedAssessment[] = snap.docs.map((d) => {
        const raw = d.data() as Omit<SavedAssessment, 'id' | 'createdAtMs'> & {
          createdAt?: Timestamp | string;
        };
        let createdAtMs = Date.now();
        if (raw.createdAt && typeof raw.createdAt === 'object' && 'toMillis' in raw.createdAt) {
          createdAtMs = raw.createdAt.toMillis();
        } else if (typeof raw.createdAt === 'string') {
          const parsed = Date.parse(raw.createdAt);
          if (Number.isFinite(parsed)) createdAtMs = parsed;
        }
        return {
          ...raw,
          id: d.id,
          createdAtMs,
        };
      });
      items.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'assessments');
      } catch (wrapped) {
        onErr(wrapped instanceof Error ? wrapped.message : String(wrapped));
      }
    },
  );
}

export async function saveAssessment(result: AnalysisResult): Promise<string> {
  const user = await ensureSignedIn();
  const payload = {
    ownerId: user.uid,
    title: result.title.slice(0, 120),
    createdAt: serverTimestamp(),
    mode: result.mode,
    provider: result.provider.slice(0, 40),
    model: result.model.slice(0, 80),
    sourcesSummary: result.sourcesSummary.slice(0, 10).map((s) => s.slice(0, 80)),
    domainScores: result.domainScores,
    selfDomainScores: result.selfDomainScores,
    axes: result.axes,
    insights: {
      summary: result.insights.summary.slice(0, 600),
      strengths: result.insights.strengths.slice(0, 4).map((s) => s.slice(0, 220)),
      blindSpots: result.insights.blindSpots.slice(0, 4).map((s) => s.slice(0, 220)),
      nextActions: result.insights.nextActions.slice(0, 4).map((s) => s.slice(0, 220)),
    },
    anonymizationStats: {
      messagesAnalyzed: Math.max(0, Math.round(result.anonymizationStats.messagesAnalyzed)),
      redactedItems: Math.max(0, Math.round(result.anonymizationStats.redactedItems)),
      sourcesCount: Math.max(0, Math.round(result.anonymizationStats.sourcesCount)),
    },
  };
  try {
    const ref = await addDoc(collection(db, 'assessments'), payload);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'assessments');
  }
}

export async function removeAssessment(id: string): Promise<void> {
  await ensureSignedIn();
  const path = `assessments/${id}`;
  try {
    await deleteDoc(doc(db, 'assessments', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveDraft(answers: Record<string, number>, freeNotes: string): Promise<void> {
  const user = await ensureSignedIn();
  const path = `drafts/${user.uid}`;
  const cleanAnswers: Record<string, number> = {};
  for (const [k, v] of Object.entries(answers)) {
    const num = Math.round(Number(v));
    if (Number.isFinite(num) && num >= 1 && num <= 5) cleanAnswers[k] = num;
  }
  try {
    await setDoc(doc(db, 'drafts', user.uid), {
      ownerId: user.uid,
      answers: cleanAnswers,
      freeNotes: freeNotes.slice(0, 3000),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function loadDraft(uid: string): Promise<SavedDraft | null> {
  const path = `drafts/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'drafts', uid));
    if (!snap.exists()) return null;
    const data = snap.data() as { answers?: Record<string, number>; freeNotes?: string };
    return {
      answers: data.answers || {},
      freeNotes: typeof data.freeNotes === 'string' ? data.freeNotes : '',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function getIdToken(): Promise<string> {
  const user = await ensureSignedIn();
  return user.getIdToken();
}
