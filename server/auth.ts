import type { Request, Response, NextFunction } from 'express';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import fs from 'fs';
import path from 'path';

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
let projectId = process.env.FIREBASE_PROJECT_ID || '';
let firestoreDatabaseId = process.env.FIRESTORE_DATABASE_ID || '(default)';

try {
  if (fs.existsSync(configPath)) {
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    if (typeof raw?.projectId === 'string' && raw.projectId) {
      projectId = raw.projectId;
    }
    if (typeof raw?.firestoreDatabaseId === 'string' && raw.firestoreDatabaseId) {
      firestoreDatabaseId = raw.firestoreDatabaseId;
    }
  }
} catch {
  // Handled during token verification
}

const JWKS_URL = new URL(
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
);
const jwks = createRemoteJWKSet(JWKS_URL);

export const BOOTSTRAPPED_ADMIN_EMAIL = 'poorvi99800@gmail.com';

export interface VerifiedUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

export interface AdminVerificationResult {
  isAdmin: boolean;
  source: 'owner' | 'admins-registry' | 'none';
  role: 'admin' | 'student';
  uid: string;
  email: string | null;
  emailVerified: boolean;
  verifiedAt: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: VerifiedUser;
      rawIdToken?: string;
      adminCheck?: AdminVerificationResult;
    }
  }
}

export function getFirebaseServerConfig() {
  return {
    projectId,
    firestoreDatabaseId,
    configured: Boolean(projectId),
  };
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token || !projectId) {
    res.status(401).json({ error: 'Invalid authentication context.' });
    return;
  }

  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
    });

    const uid = typeof payload.sub === 'string' ? payload.sub : '';
    if (!uid) {
      res.status(401).json({ error: 'Invalid user token.' });
      return;
    }

    req.user = {
      uid,
      email: typeof payload.email === 'string' ? payload.email : null,
      emailVerified: payload.email_verified === true,
    };
    req.rawIdToken = token;
    next();
  } catch {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
}

/**
 * Trusted server-side admin verification using:
 * 1) Verified email matching the bootstrapped institution owner email, OR
 * 2) Presence of `/admins/{uid}` verified directly against Cloud Firestore REST API
 *    forwarding the caller's verified Firebase ID token (Firestore rules protect `/admins`).
 *
 * Never trusts mutable client profile fields or frontend-only flags.
 */
export async function verifyAdminAccess(
  user: VerifiedUser,
  idToken: string
): Promise<AdminVerificationResult> {
  const verifiedAt = new Date().toISOString();
  const base: AdminVerificationResult = {
    isAdmin: false,
    source: 'none',
    role: 'student',
    uid: user.uid,
    email: user.email,
    emailVerified: user.emailVerified,
    verifiedAt,
  };

  if (!user.emailVerified) {
    return base;
  }

  if ((user.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) {
    return {
      ...base,
      isAdmin: true,
      source: 'owner',
      role: 'admin',
    };
  }

  if (!projectId || !idToken || !/^[a-zA-Z0-9_-]{1,128}$/.test(user.uid)) {
    return base;
  }

  const encodedDb = encodeURIComponent(firestoreDatabaseId);
  const encodedUid = encodeURIComponent(user.uid);
  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodedDb}/documents/admins/${encodedUid}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const resp = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
      signal: controller.signal,
    });

    if (resp.ok) {
      return {
        ...base,
        isAdmin: true,
        source: 'admins-registry',
        role: 'admin',
      };
    }
    return base;
  } catch {
    return base;
  } finally {
    clearTimeout(timer);
  }
}

export async function requireAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (!req.user || !req.rawIdToken) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const result = await verifyAdminAccess(req.user, req.rawIdToken);
  if (!result.isAdmin) {
    res.status(403).json({
      error: result.emailVerified
        ? 'Administrator privileges required to access this resource.'
        : 'Please verify your email address before accessing administrator features.',
    });
    return;
  }

  req.adminCheck = result;
  next();
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimitByUser(maxPerMinute = 30) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${req.user?.uid ?? req.ip}:${req.path}`;
    const now = Date.now();
    if (rateBuckets.size > 500) {
      for (const [bucketKey, bucket] of rateBuckets) {
        if (now > bucket.resetAt) {
          rateBuckets.delete(bucketKey);
        }
      }
    }
    const existing = rateBuckets.get(key);
    if (!existing || now > existing.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    if (existing.count >= maxPerMinute) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    existing.count += 1;
    next();
  };
}
