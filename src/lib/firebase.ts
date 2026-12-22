import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const ADMIN_EMAIL = 'poorvi99800@gmail.com';
export const DEFAULT_INSTITUTION = {
  institutionName: 'Annamacharya Institute of Technology and Sciences',
  shortName: 'AITS',
  location: 'Tirupati, Andhra Pradesh, India',
  studentCategory: 'B.Tech',
};
export const DEFAULT_COLLEGE = `${DEFAULT_INSTITUTION.institutionName} (${DEFAULT_INSTITUTION.shortName}), ${DEFAULT_INSTITUTION.location}`;

export function formatInstitutionLabel(config: {
  institutionName: string;
  shortName: string;
  location: string;
}): string {
  const name = config.institutionName.trim();
  const short = config.shortName.trim();
  const loc = config.location.trim();
  const base = short ? `${name} (${short})` : name;
  return loc ? `${base}, ${loc}` : base;
}

export function isLegacyInstitutionName(raw?: string | null): boolean {
  if (!raw) return false;
  const lower = raw.toLowerCase();
  return lower.includes('anna university') || lower.includes('auitst');
}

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
  const message = error instanceof Error ? error.message : String(error);
  if (import.meta.env.DEV) {
    console.error(`[Firestore ${operationType}] ${path || 'unknown'}:`, message);
  }
  const friendly = message.toLowerCase().includes('permission')
    ? 'You do not have permission to perform this action.'
    : message.toLowerCase().includes('offline')
      ? 'You appear to be offline. Please check your connection and try again.'
      : `Unable to complete database ${operationType}. Please try again.`;
  throw new Error(friendly);
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'institutionConfig', 'default'));
  } catch (error) {
    if (
      import.meta.env.DEV &&
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
