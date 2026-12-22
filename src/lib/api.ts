import { auth } from './firebase';

async function getAuthHeaders(isFormData = false): Promise<HeadersInit> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to use this feature.');
  }
  const token = await user.getIdToken();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (!isFormData) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

export async function apiGet<T>(endpoint: string): Promise<T> {
  const headers = await getAuthHeaders(false);
  const res = await fetch(endpoint, {
    method: 'GET',
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function apiPost<T>(endpoint: string, body: unknown): Promise<T> {
  const headers = await getAuthHeaders(false);
  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export interface StorageStatusResponse {
  provider: 'supabase';
  configured: boolean;
  bucket: string;
  missing: string[];
}

export interface DocumentUploadStorageResult {
  provider: 'supabase';
  configured: boolean;
  stored: boolean;
  storagePath: string;
  bucket: string;
  message: string;
  error?: string;
}

export interface AdminVerifyResponse {
  isAdmin: boolean;
  source: 'owner' | 'admins-registry' | 'none';
  role: 'admin' | 'student';
  uid: string;
  email: string | null;
  emailVerified: boolean;
  verifiedAt: string;
}

export interface AdminSystemStatusResponse {
  admin: AdminVerifyResponse;
  storage: StorageStatusResponse;
  firebase: {
    projectId: string;
    firestoreDatabaseId: string;
    configured: boolean;
  };
}

export async function apiVerifyAdmin(): Promise<AdminVerifyResponse> {
  return apiGet<AdminVerifyResponse>('/api/admin/verify');
}

export async function apiGetAdminSystemStatus(): Promise<AdminSystemStatusResponse> {
  return apiGet<AdminSystemStatusResponse>('/api/admin/system-status');
}

export async function apiGetStorageStatus(): Promise<StorageStatusResponse> {
  return apiGet<StorageStatusResponse>('/api/storage/status');
}

export async function apiGetSignedUrl(
  storagePath: string,
  options?: { download?: boolean; fileName?: string }
): Promise<{ signedUrl: string; expiresIn: number }> {
  return apiPost<{ signedUrl: string; expiresIn: number }>('/api/storage/signed-url', {
    storagePath,
    download: options?.download,
    fileName: options?.fileName,
  });
}

export async function apiDeleteStoredFile(
  storagePath: string
): Promise<{ ok: boolean; configured: boolean; message: string }> {
  return apiPost<{ ok: boolean; configured: boolean; message: string }>('/api/storage/delete', {
    storagePath,
  });
}

export async function apiUploadDocument(
  file: File,
  visibility: 'private' | 'official' = 'private'
): Promise<{
  fileName: string;
  fileType: 'pdf' | 'docx' | 'txt' | 'image';
  fileSizeBytes: number;
  extractedText: string;
  pageCount: number;
  emptyWarning: boolean;
  storage: DocumentUploadStorageResult;
}> {
  const headers = await getAuthHeaders(true);
  const formData = new FormData();
  formData.append('file', file);
  formData.append('visibility', visibility);
  const res = await fetch('/api/documents/extract', {
    method: 'POST',
    headers,
    body: formData,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Upload failed (${res.status})`);
  }
  return data;
}
