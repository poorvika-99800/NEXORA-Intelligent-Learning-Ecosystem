import type { VerifiedUser } from './auth.ts';

export interface SupabaseStorageStatus {
  provider: 'supabase';
  configured: boolean;
  bucket: string;
  missing: string[];
}

export interface SupabaseUploadResult {
  provider: 'supabase';
  configured: boolean;
  stored: boolean;
  storagePath: string;
  bucket: string;
  message: string;
  error?: string;
}

const DEFAULT_BUCKET = 'nexora-study-material';
const PLACEHOLDER_MARKERS = ['YOUR_PROJECT_REF', 'YOUR_SUPABASE_SECRET_KEY', 'MY_SUPABASE'];
const SAFE_SEGMENT_RE = /^[a-zA-Z0-9._-]+$/;
const SAFE_ID_RE = /^[a-zA-Z0-9_-]+$/;
const BOOTSTRAPPED_ADMIN_EMAIL = 'poorvi99800@gmail.com';

interface ResolvedSupabaseConfig {
  configured: boolean;
  url: string;
  origin: string;
  secretKey: string;
  bucket: string;
  missing: string[];
}

function isPlaceholder(val: string): boolean {
  if (!val) return true;
  return PLACEHOLDER_MARKERS.some((marker) => val.includes(marker));
}

function resolveSupabaseConfig(): ResolvedSupabaseConfig {
  const rawUrl = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const rawKey = (process.env.SUPABASE_SECRET_KEY || '').trim();
  const rawBucket = (process.env.SUPABASE_STORAGE_BUCKET || '').trim() || DEFAULT_BUCKET;
  const bucket = SAFE_SEGMENT_RE.test(rawBucket) ? rawBucket : DEFAULT_BUCKET;

  const missing: string[] = [];
  let validUrl = '';
  let origin = '';

  if (isPlaceholder(rawUrl)) {
    missing.push('SUPABASE_URL');
  } else {
    try {
      const parsed = new URL(rawUrl);
      const isValidProtocol = parsed.protocol === 'https:' || parsed.protocol === 'http:';
      const hasNoCredentials = !parsed.username && !parsed.password;
      if (isValidProtocol && hasNoCredentials) {
        validUrl = rawUrl;
        origin = parsed.origin;
      } else {
        missing.push('SUPABASE_URL');
      }
    } catch {
      missing.push('SUPABASE_URL');
    }
  }

  if (isPlaceholder(rawKey)) {
    missing.push('SUPABASE_SECRET_KEY');
  }

  return {
    configured: missing.length === 0,
    url: validUrl,
    origin,
    secretKey: missing.includes('SUPABASE_SECRET_KEY') ? '' : rawKey,
    bucket,
    missing,
  };
}

export function getSupabaseStorageStatus(): SupabaseStorageStatus {
  const cfg = resolveSupabaseConfig();
  return {
    provider: 'supabase',
    configured: cfg.configured,
    bucket: cfg.bucket,
    missing: cfg.missing,
  };
}

export function isBootstrappedAdmin(user: VerifiedUser): boolean {
  return user.emailVerified && (user.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
}

export function buildSafeStoragePath(
  uid: string,
  fileName: string,
  scope: 'materials' | 'official' = 'materials'
): string {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '') || 'user';
  const baseName = fileName.replace(/^.*[/\\]/, '');
  const sanitized = baseName
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/\.{2,}/g, '_')
    .replace(/^_+/, '')
    .slice(0, 120);
  const finalName = sanitized || 'document';
  const safeScope = scope === 'official' ? 'official' : 'materials';
  return `${safeScope}/${safeUid}/${Date.now()}_${finalName}`;
}

export function isAuthorizedStoragePath(
  storagePath: string,
  user: VerifiedUser,
  mode: 'read' | 'delete',
  isAdminOverride = false
): boolean {
  if (!storagePath || typeof storagePath !== 'string' || storagePath.length > 380) {
    return false;
  }
  if (
    storagePath.startsWith('/') ||
    storagePath.includes('\\') ||
    storagePath.includes('..') ||
    storagePath.includes('%') ||
    storagePath.includes('\0')
  ) {
    return false;
  }

  const parts = storagePath.split('/');
  if (parts.length !== 3) {
    return false;
  }

  const [scope, ownerSegment, fileSegment] = parts;
  if (scope !== 'materials' && scope !== 'official') {
    return false;
  }
  if (!SAFE_ID_RE.test(ownerSegment) || !SAFE_SEGMENT_RE.test(fileSegment)) {
    return false;
  }

  const adminPrivileged = isAdminOverride || isBootstrappedAdmin(user);

  if (mode === 'delete') {
    return ownerSegment === user.uid || (scope === 'official' && adminPrivileged);
  }

  // Read access: owner can read their private/official files; any signed-in student can read official/ files.
  return ownerSegment === user.uid || scope === 'official' || adminPrivileged;
}

function encodeStoragePath(storagePath: string): string {
  return storagePath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function buildAuthHeaders(secretKey: string, contentType?: string): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: secretKey,
  };
  // Modern sb_secret_ keys authenticate strictly via the apikey header (not as Bearer JWTs).
  // Attach Authorization: Bearer only when a legacy 3-segment JWT key is supplied.
  if (secretKey.split('.').length === 3) {
    headers.Authorization = `Bearer ${secretKey}`;
  }
  if (contentType) {
    headers['Content-Type'] = contentType;
  }
  return headers;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function uploadToSupabaseStorage(params: {
  buffer: Buffer;
  storagePath: string;
  mimeType: string;
}): Promise<SupabaseUploadResult> {
  const cfg = resolveSupabaseConfig();
  if (!cfg.configured) {
    return {
      provider: 'supabase',
      configured: false,
      stored: false,
      storagePath: '',
      bucket: cfg.bucket,
      message:
        'Supabase Storage is not configured yet. Extracted text and metadata are ready to save, while permanent original-file storage awaits server configuration.',
    };
  }

  const encodedPath = encodeStoragePath(params.storagePath);
  const endpoint = `${cfg.url}/storage/v1/object/${encodeURIComponent(cfg.bucket)}/${encodedPath}`;

  try {
    const res = await fetchWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: {
          ...buildAuthHeaders(cfg.secretKey, params.mimeType || 'application/octet-stream'),
          'x-upsert': 'false',
        },
        body: new Uint8Array(params.buffer),
      },
      20_000
    );

    if (!res.ok) {
      const errorHint =
        res.status === 401 || res.status === 403
          ? 'Supabase rejected the storage credentials or bucket permissions.'
          : res.status === 404
            ? `Supabase bucket "${cfg.bucket}" was not found.`
            : `Supabase upload returned status ${res.status}.`;
      return {
        provider: 'supabase',
        configured: true,
        stored: false,
        storagePath: '',
        bucket: cfg.bucket,
        message: `${errorHint} Only extracted text and metadata will be saved.`,
        error: errorHint,
      };
    }

    return {
      provider: 'supabase',
      configured: true,
      stored: true,
      storagePath: params.storagePath,
      bucket: cfg.bucket,
      message: 'Original file stored securely in Supabase Storage.',
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const errorHint = isAbort
      ? 'Timed out while uploading the original file to Supabase Storage.'
      : 'Could not reach Supabase Storage.';
    return {
      provider: 'supabase',
      configured: true,
      stored: false,
      storagePath: '',
      bucket: cfg.bucket,
      message: `${errorHint} Only extracted text and metadata will be saved.`,
      error: errorHint,
    };
  }
}

export async function createSupabaseSignedUrl(
  storagePath: string,
  expiresInSeconds = 300,
  downloadFileName?: string
): Promise<{ ok: true; signedUrl: string; expiresIn: number } | { ok: false; status: number; error: string }> {
  const cfg = resolveSupabaseConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      status: 503,
      error: 'Supabase Storage is not configured yet. Configure SUPABASE_URL and SUPABASE_SECRET_KEY on the server to preview or download original files.',
    };
  }

  const safeExpires = Math.min(Math.max(Math.floor(expiresInSeconds), 60), 900);
  const encodedPath = encodeStoragePath(storagePath);
  const endpoint = `${cfg.url}/storage/v1/object/sign/${encodeURIComponent(cfg.bucket)}/${encodedPath}`;

  try {
    const res = await fetchWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: buildAuthHeaders(cfg.secretKey, 'application/json'),
        body: JSON.stringify({ expiresIn: safeExpires }),
      },
      10_000
    );

    if (!res.ok) {
      return {
        ok: false,
        status: res.status === 404 ? 404 : 502,
        error:
          res.status === 404
            ? 'Original file was not found in Supabase Storage.'
            : 'Could not create a temporary download link from Supabase Storage.',
      };
    }

    const payload = (await res.json().catch(() => ({}))) as { signedURL?: string; signedUrl?: string };
    const relativeOrFull = payload.signedURL || payload.signedUrl || '';
    if (!relativeOrFull) {
      return { ok: false, status: 502, error: 'Supabase Storage did not return a signed URL.' };
    }

    const fullPath = relativeOrFull.startsWith('http')
      ? relativeOrFull
      : `${cfg.url}/storage/v1${relativeOrFull.startsWith('/') ? '' : '/'}${relativeOrFull}`;

    const parsed = new URL(fullPath);
    if (parsed.origin !== cfg.origin || (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')) {
      return { ok: false, status: 502, error: 'Received an unexpected signed URL origin.' };
    }

    if (downloadFileName) {
      const safeDownload = downloadFileName.replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 120);
      if (safeDownload) {
        parsed.searchParams.set('download', safeDownload);
      }
    }

    return { ok: true, signedUrl: parsed.toString(), expiresIn: safeExpires };
  } catch {
    return {
      ok: false,
      status: 502,
      error: 'Unable to reach Supabase Storage right now.',
    };
  }
}

export async function deleteFromSupabaseStorage(
  storagePath: string
): Promise<{ ok: boolean; configured: boolean; message: string }> {
  const cfg = resolveSupabaseConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      configured: false,
      message: 'Supabase Storage is not configured; skipped remote object deletion.',
    };
  }

  const encodedPath = encodeStoragePath(storagePath);
  const endpoint = `${cfg.url}/storage/v1/object/${encodeURIComponent(cfg.bucket)}/${encodedPath}`;

  try {
    const res = await fetchWithTimeout(
      endpoint,
      {
        method: 'DELETE',
        headers: buildAuthHeaders(cfg.secretKey),
      },
      10_000
    );

    if (res.ok || res.status === 404) {
      return { ok: true, configured: true, message: 'Stored file removed from Supabase Storage.' };
    }
    return {
      ok: false,
      configured: true,
      message: `Supabase Storage returned status ${res.status} when deleting the file.`,
    };
  } catch {
    return {
      ok: false,
      configured: true,
      message: 'Could not reach Supabase Storage to delete the remote file.',
    };
  }
}
