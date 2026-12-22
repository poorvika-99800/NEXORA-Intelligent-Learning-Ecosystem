import crypto from 'crypto';
import type { GeneratedQuestion } from './gemini.ts';

export type QuizExplanationLanguage = 'English' | 'Telugu';

interface SealedQuizPayload {
  uid: string;
  exp: number;
  language: QuizExplanationLanguage;
  questions: GeneratedQuestion[];
}

const EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32);

function getEncryptionKey(): Buffer {
  const configured = (process.env.QUIZ_SIGNING_SECRET || '').trim();
  if (configured.length >= 16) {
    return crypto.createHash('sha256').update(configured).digest();
  }
  return EPHEMERAL_FALLBACK_KEY;
}

export function sealQuizAnswerKey(params: {
  uid: string;
  language: QuizExplanationLanguage;
  questions: GeneratedQuestion[];
  ttlMs?: number;
}): string {
  const payload: SealedQuizPayload = {
    uid: params.uid,
    exp: Date.now() + (params.ttlMs ?? 6 * 60 * 60 * 1000),
    language: params.language,
    questions: params.questions,
  };

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(payload), 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return [
    iv.toString('base64url'),
    tag.toString('base64url'),
    encrypted.toString('base64url'),
  ].join('.');
}

export function unsealQuizAnswerKey(
  token: string,
  expectedUid: string
): { ok: true; payload: SealedQuizPayload } | { ok: false; status: number; error: string } {
  if (!token || typeof token !== 'string' || token.length > 160_000) {
    return { ok: false, status: 400, error: 'Missing or invalid quiz session token.' };
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    return { ok: false, status: 400, error: 'Malformed quiz session token.' };
  }

  try {
    const [ivB64, tagB64, dataB64] = parts;
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const encrypted = Buffer.from(dataB64, 'base64url');

    if (iv.length !== 12 || tag.length !== 16 || encrypted.length === 0) {
      return { ok: false, status: 400, error: 'Invalid quiz session token structure.' };
    }

    const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
    const payload = JSON.parse(decrypted) as SealedQuizPayload;

    if (!payload || !Array.isArray(payload.questions) || payload.questions.length === 0) {
      return { ok: false, status: 400, error: 'Invalid quiz session payload.' };
    }
    if (payload.uid !== expectedUid) {
      return { ok: false, status: 403, error: 'This quiz session belongs to a different account.' };
    }
    if (typeof payload.exp !== 'number' || Date.now() > payload.exp) {
      return { ok: false, status: 410, error: 'This quiz session has expired. Please start a new quiz.' };
    }

    return { ok: true, payload };
  } catch {
    return {
      ok: false,
      status: 400,
      error: 'Quiz session could not be verified (the server may have restarted). Please generate a new quiz.',
    };
  }
}

export function stripAnswerKey(questions: GeneratedQuestion[]) {
  return questions.map((q) => ({
    id: q.id,
    type: q.type,
    topic: q.topic,
    question: q.question,
    ...(q.options ? { options: q.options } : {}),
  }));
}
