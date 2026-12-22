import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import path from 'path';
import { z } from 'zod';
import {
  getFirebaseServerConfig,
  rateLimitByUser,
  requireAdmin,
  requireAuth,
  verifyAdminAccess,
} from './server/auth.ts';
import { detectFileType, extractDocumentText } from './server/extract.ts';
import {
  buildSafeStoragePath,
  createSupabaseSignedUrl,
  deleteFromSupabaseStorage,
  getSupabaseStorageStatus,
  isAuthorizedStoragePath,
  uploadToSupabaseStorage,
} from './server/storage.ts';
import {
  sealQuizAnswerKey,
  stripAnswerKey,
  unsealQuizAnswerKey,
} from './server/quizCrypto.ts';
import {
  askMentor,
  evaluateShortAnswers,
  generateAdaptiveStudyPlan,
  generateBacklogRecoveryPlan,
  generateDocumentArtifact,
  generateQuizQuestions,
  generateRecommendations,
  mapGeminiError,
} from './server/gemini.ts';

const app = express();
const parsedPort = Number(process.env.PORT || 3000);
const PORT = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : 3000;
const isProduction = process.env.NODE_ENV === 'production';

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (isProduction) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});
app.use(express.json({ limit: '4mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 },
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'nexora' });
});

// ─── Server-Side Admin Role Verification ───────────────────────────────────
app.get('/api/admin/verify', requireAuth, rateLimitByUser(30), async (req, res) => {
  if (!req.user || !req.rawIdToken) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const result = await verifyAdminAccess(req.user, req.rawIdToken);
  res.json(result);
});

app.get('/api/admin/system-status', requireAuth, requireAdmin, rateLimitByUser(20), (req, res) => {
  res.json({
    admin: req.adminCheck,
    storage: getSupabaseStorageStatus(),
    firebase: getFirebaseServerConfig(),
  });
});

// ─── Supabase Storage Integration (Server-Side Only) ───────────────────────
app.get('/api/storage/status', requireAuth, (_req, res) => {
  res.json(getSupabaseStorageStatus());
});

const signedUrlSchema = z.object({
  storagePath: z.string().min(1).max(380),
  download: z.boolean().optional(),
  fileName: z.string().max(180).optional(),
});

app.post('/api/storage/signed-url', requireAuth, rateLimitByUser(30), async (req, res) => {
  const parsed = signedUrlSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid file request.' });
    return;
  }

  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const isAdminCaller = req.rawIdToken
    ? (await verifyAdminAccess(req.user, req.rawIdToken)).isAdmin
    : false;
  if (!isAuthorizedStoragePath(parsed.data.storagePath, req.user, 'read', isAdminCaller)) {
    res.status(403).json({ error: 'You do not have permission to access this file.' });
    return;
  }

  const result = await createSupabaseSignedUrl(
    parsed.data.storagePath,
    300,
    parsed.data.download ? parsed.data.fileName : undefined
  );
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }

  res.json({ signedUrl: result.signedUrl, expiresIn: result.expiresIn });
});

const deleteStorageSchema = z.object({
  storagePath: z.string().min(1).max(380),
});

app.post('/api/storage/delete', requireAuth, rateLimitByUser(20), async (req, res) => {
  const parsed = deleteStorageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid file path.' });
    return;
  }

  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const isAdminCaller = req.rawIdToken
    ? (await verifyAdminAccess(req.user, req.rawIdToken)).isAdmin
    : false;
  if (!isAuthorizedStoragePath(parsed.data.storagePath, req.user, 'delete', isAdminCaller)) {
    res.status(403).json({ error: 'You do not have permission to delete this file.' });
    return;
  }

  const result = await deleteFromSupabaseStorage(parsed.data.storagePath);
  res.json(result);
});

// ─── Document Upload, Text Extraction & Optional Supabase Upload ───────────
app.post('/api/documents/extract', requireAuth, rateLimitByUser(15), upload.single('file'), async (req, res) => {
  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'No file provided.' });
      return;
    }

    const fileType = detectFileType(file.originalname, file.mimetype);
    if (!fileType) {
      res.status(400).json({ error: 'Unsupported file type. Upload PDF, DOCX, TXT, PNG, JPG, or WEBP.' });
      return;
    }

    const extracted = await extractDocumentText({
      buffer: file.buffer,
      fileType,
      mimeType: file.mimetype,
    });

    const requestedOfficial = req.body?.visibility === 'official';
    const isAdminCaller =
      requestedOfficial && req.user && req.rawIdToken
        ? (await verifyAdminAccess(req.user, req.rawIdToken)).isAdmin
        : false;
    const scope = requestedOfficial && isAdminCaller ? 'official' : 'materials';
    const storagePath = buildSafeStoragePath(req.user?.uid || 'user', file.originalname, scope);
    const storageResult = await uploadToSupabaseStorage({
      buffer: file.buffer,
      storagePath,
      mimeType: file.mimetype,
    });

    res.json({
      fileName: file.originalname.slice(0, 180),
      fileType,
      fileSizeBytes: file.size,
      extractedText: extracted.text,
      pageCount: extracted.pageCount,
      emptyWarning: extracted.text.length < 20,
      storage: storageResult,
    });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// ─── NEXORA Mentor AI Chat ─────────────────────────────────────────────────
const mentorSchema = z.object({
  question: z.string().min(1).max(6000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(20000),
      })
    )
    .max(20)
    .default([]),
  answerFormat: z.enum(['2-mark', '5-mark', '10-mark', 'conceptual', 'beginner']).default('conceptual'),
  language: z.enum(['English', 'Telugu', 'Simple English']).default('English'),
  subjectName: z.string().max(140).optional(),
  documentContext: z
    .object({
      title: z.string().max(180),
      content: z.string().max(180000),
    })
    .nullable()
    .optional(),
});

app.post('/api/ai/mentor', requireAuth, rateLimitByUser(25), async (req, res) => {
  try {
    const parsed = mentorSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid mentor request payload.' });
      return;
    }
    const answer = await askMentor(parsed.data);
    res.json(answer);
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// ─── Document Intelligence Artifacts ───────────────────────────────────────
const docArtifactSchema = z.object({
  title: z.string().min(1).max(180),
  subjectName: z.string().min(1).max(140),
  extractedText: z.string().min(20).max(180000),
  noteType: z.enum(['summary', 'notes', 'definitions', 'formulas', 'concepts', 'questions', 'flashcards', 'revision']),
  language: z.enum(['English', 'Telugu', 'Simple English']).default('English'),
});

app.post('/api/ai/document-artifact', requireAuth, rateLimitByUser(20), async (req, res) => {
  try {
    const parsed = docArtifactSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Document has insufficient text or invalid parameters.' });
      return;
    }
    const artifact = await generateDocumentArtifact(parsed.data);
    res.json(artifact);
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// ─── Quiz Studio Generation & Server-Side Evaluation ───────────────────────
const quizGenSchema = z.object({
  subjectName: z.string().min(1).max(140),
  semester: z.number().int().min(1).max(8).optional(),
  unit: z.string().max(120).optional(),
  topic: z.string().max(160).optional(),
  quizType: z.enum(['subject', 'unit', 'topic', 'document', 'random', 'exam']),
  difficulty: z.enum(['Easy', 'Medium', 'Hard']),
  questionCount: z.number().int().min(3).max(20).default(8),
  explanationLanguage: z.enum(['English', 'Telugu']).default('English'),
  documentText: z.string().max(180000).optional(),
  syllabusContext: z.string().max(24000).optional(),
});

app.post('/api/ai/quiz/generate', requireAuth, rateLimitByUser(15), async (req, res) => {
  try {
    const parsed = quizGenSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid quiz parameters.' });
      return;
    }
    const uid = req.user?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const fullQuestions = await generateQuizQuestions(parsed.data);
    if (fullQuestions.length === 0) {
      res.status(502).json({ error: 'Could not generate questions. Please try again.' });
      return;
    }

    const answerKeyToken = sealQuizAnswerKey({
      uid,
      language: parsed.data.explanationLanguage,
      questions: fullQuestions,
    });

    // Strictly strip correctAnswer and explanation before returning to client
    res.json({
      questions: stripAnswerKey(fullQuestions),
      answerKeyToken,
      explanationLanguage: parsed.data.explanationLanguage,
    });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

const quizEvalSchema = z.object({
  answerKeyToken: z.string().min(1).max(160_000),
  answers: z.record(z.string(), z.string()),
});

app.post('/api/ai/quiz/evaluate', requireAuth, rateLimitByUser(20), async (req, res) => {
  try {
    const parsed = quizEvalSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid quiz submission.' });
      return;
    }
    const uid = req.user?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const unsealed = unsealQuizAnswerKey(parsed.data.answerKeyToken, uid);
    if (!unsealed.ok) {
      res.status(unsealed.status).json({ error: unsealed.error });
      return;
    }

    const { questions, language } = unsealed.payload;
    const { answers } = parsed.data;
    const shortItems = questions
      .filter((q) => q.type === 'short-answer' && (answers[q.id] || '').trim().length > 0)
      .map((q) => ({
        id: q.id,
        question: q.question,
        expectedAnswer: q.correctAnswer,
        studentAnswer: (answers[q.id] || '').slice(0, 2000),
      }));

    const shortResults = await evaluateShortAnswers(shortItems, language);

    let correctCount = 0;
    let incorrectCount = 0;
    let unansweredCount = 0;
    const topicMap: Record<string, { correct: number; total: number }> = {};

    const results = questions.map((q) => {
      const userAnswer = (answers[q.id] || '').trim();
      const bucket = topicMap[q.topic] || { correct: 0, total: 0 };
      bucket.total += 1;

      if (!userAnswer) {
        unansweredCount += 1;
        topicMap[q.topic] = bucket;
        return {
          ...q,
          userAnswer: '',
          isCorrect: false,
          feedback: q.explanation || (language === 'Telugu' ? 'సమాధానం ఇవ్వలేదు.' : 'Not answered.'),
        };
      }

      let isCorrect = false;
      let feedback = q.explanation;

      if (q.type === 'short-answer') {
        const evalItem = shortResults[q.id];
        isCorrect = evalItem ? evalItem.isCorrect : false;
        feedback = evalItem?.feedback
          ? `${evalItem.feedback}\n\n${q.explanation ? (language === 'Telugu' ? `వివరణ: ${q.explanation}` : `Explanation: ${q.explanation}`) : ''}`.trim()
          : q.explanation;
      } else {
        isCorrect = userAnswer.toLowerCase() === q.correctAnswer.trim().toLowerCase();
      }

      if (isCorrect) {
        correctCount += 1;
        bucket.correct += 1;
      } else {
        incorrectCount += 1;
      }
      topicMap[q.topic] = bucket;

      return { ...q, userAnswer, isCorrect, feedback };
    });

    const totalQuestions = questions.length;
    const percentage = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
    const weakTopics = Object.entries(topicMap)
      .filter(([, s]) => s.correct / s.total < 0.65)
      .map(([t]) => t);

    res.json({
      totalQuestions,
      correctCount,
      incorrectCount,
      unansweredCount,
      percentage,
      explanationLanguage: language,
      weakTopics,
      topicBreakdown: Object.entries(topicMap).map(([topic, s]) => ({
        topic,
        correct: s.correct,
        total: s.total,
        accuracy: Math.round((s.correct / s.total) * 100),
      })),
      results,
    });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// ─── Backlog Recovery Plan ─────────────────────────────────────────────────
const backlogSchema = z.object({
  subjectName: z.string().min(1).max(140),
  subjectCode: z.string().min(1).max(32),
  originalSemester: z.number().int().min(1).max(8),
  attemptCount: z.number().int().min(1).max(20),
  weakTopics: z.string().max(1000).default(''),
  nextExamDate: z.string().max(24).optional(),
  dailyHours: z.number().min(0.5).max(12).default(2),
});

app.post('/api/ai/backlog-plan', requireAuth, rateLimitByUser(12), async (req, res) => {
  try {
    const parsed = backlogSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid backlog plan parameters.' });
      return;
    }
    const plan = await generateBacklogRecoveryPlan(parsed.data);
    res.json({ plan });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// ─── Adaptive Study Planner ────────────────────────────────────────────────
const plannerSchema = z.object({
  dailyHours: z.number().min(0.5).max(16),
  preferredSessionMinutes: z.number().int().min(15).max(180).default(45),
  startDate: z.string().max(24),
  days: z.number().int().min(1).max(7).default(7),
  subjects: z.array(z.string().max(140)).max(20),
  exams: z
    .array(
      z.object({
        subjectName: z.string().max(140),
        examDate: z.string().max(24),
        examType: z.string().max(40),
      })
    )
    .max(20)
    .default([]),
  backlogs: z
    .array(
      z.object({
        subjectName: z.string().max(140),
        weakTopics: z.string().max(500).optional(),
        nextExamDate: z.string().max(24).optional(),
      })
    )
    .max(15)
    .default([]),
  weakTopics: z.array(z.string().max(160)).max(20).default([]),
  missedTasks: z
    .array(
      z.object({
        subjectName: z.string().max(140),
        topic: z.string().max(200),
      })
    )
    .max(20)
    .default([]),
});

app.post('/api/ai/study-plan', requireAuth, rateLimitByUser(12), async (req, res) => {
  try {
    const parsed = plannerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid study plan parameters.' });
      return;
    }
    const plan = await generateAdaptiveStudyPlan(parsed.data);
    res.json(plan);
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// ─── Personalized Dashboard Recommendations ────────────────────────────────
const recSchema = z.object({
  studentName: z.string().max(120),
  subjectsCount: z.number().int().min(0),
  activeBacklogs: z.number().int().min(0),
  avgQuizScore: z.number().nullable(),
  weakTopics: z.array(z.string().max(160)).max(10).default([]),
  pendingTasks: z.number().int().min(0),
  upcomingExams: z.array(z.string().max(160)).max(10).default([]),
});

app.post('/api/ai/recommendations', requireAuth, rateLimitByUser(12), async (req, res) => {
  try {
    const parsed = recSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid recommendation context.' });
      return;
    }
    const recommendations = await generateRecommendations(parsed.data);
    res.json({ recommendations });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// Return JSON 404 for unknown API endpoints instead of falling through to SPA HTML
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Clean JSON error handling for Multer uploads, malformed JSON, and unexpected errors
app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ error: 'File exceeds the 12 MB upload limit.' });
      return;
    }
    res.status(400).json({ error: 'Invalid file upload request.' });
    return;
  }
  if (err instanceof SyntaxError && 'status' in err) {
    res.status(400).json({ error: 'Malformed JSON request body.' });
    return;
  }
  res.status(500).json({ error: 'An unexpected server error occurred. Please try again.' });
});

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distPath, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NEXORA server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start NEXORA server:', err);
  process.exit(1);
});
