import { GoogleGenAI } from '@google/genai';

const MODEL = 'gemini-helium';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function mapGeminiError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('GEMINI_API_KEY is not configured')) {
    return {
      status: 503,
      message: 'AI service key is missing. Please configure GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'AI quota or rate limit reached. Please wait a moment and try again.',
    };
  }
  if (
    raw.includes('403') ||
    raw.includes('API_KEY_INVALID') ||
    raw.includes('PERMISSION_DENIED')
  ) {
    return {
      status: 403,
      message: 'AI service key could not be verified. Check Settings > Secrets.',
    };
  }
  if (raw.includes('404') || raw.includes('NOT_FOUND')) {
    return {
      status: 502,
      message: 'The configured AI model is temporarily unavailable. Please try again shortly.',
    };
  }
  return {
    status: 502,
    message: 'AI service is temporarily unavailable. Please try again in a moment.',
  };
}

export async function runWithRetry<T>(fn: () => Promise<T>, attempts = 2): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.includes('403') ||
        msg.includes('API_KEY_INVALID') ||
        msg.includes('not configured')
      ) {
        throw err;
      }
      if (i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 600 * (i + 1)));
      }
    }
  }
  throw lastErr;
}

export { mapGeminiError };

export interface MentorMessageInput {
  role: 'user' | 'assistant';
  content: string;
}

export async function askMentor(params: {
  question: string;
  history: MentorMessageInput[];
  answerFormat: '2-mark' | '5-mark' | '10-mark' | 'conceptual' | 'beginner';
  language: 'English' | 'Telugu' | 'Simple English';
  subjectName?: string;
  documentContext?: { title: string; content: string } | null;
}) {
  const ai = getAiClient();

  const formatInstructions: Record<string, string> = {
    '2-mark':
      'Format as a crisp 2-mark university exam answer: (1) Concise Definition, (2) Key Formula or mini example if relevant, and (3) 2 sharp bullet exam points. Target 70–130 words.',
    '5-mark':
      'Format as a structured 5-mark university exam answer with clear headings: 1. Definition / Overview, 2. Core Step-by-Step Explanation, 3. Worked Example, Formula, or Code Snippet, 4. Key Examination Points.',
    '10-mark':
      'Format as a complete 10-mark university exam answer with clear headings: 1. Definition, 2. Introduction & Context, 3. Detailed Step-by-Step Explanation / Architecture, 4. Mathematical Derivation or Complete Code Example, 5. Worked Example / Dry Run & Complexity (if programming), 6. Important Formulas / Theorems, 7. Advantages, Limitations & Applications, 8. Key Examination Points & Quick Summary.',
    conceptual:
      'Explain deeply from first principles with intuition, step-by-step reasoning, analogies, mathematical rigor using LaTeX ($...$ inline, $$...$$ block), runnable code examples with line-by-line explanation when applicable, and common misconceptions to avoid.',
    beginner:
      'Explain warmly for a beginner using everyday analogies, small numbered steps, very simple vocabulary, a tiny example, and a 3-bullet recap.',
  };

  const languageInstructions: Record<string, string> = {
    English:
      'Respond in clear, structured academic English suitable for B.Tech students at Annamacharya Institute of Technology and Sciences (AITS), Tirupati, Andhra Pradesh, India.',
    Telugu:
      'Respond in clear, natural Telugu (తెలుగు) script. Keep technical terms, variable names, mathematical formulas, and programming code in standard English so exam preparation stays accurate.',
    'Simple English':
      'Respond in very simple, easy-to-follow English with short sentences and clear definitions.',
  };

  const docSection = params.documentContext
    ? `\n\nUPLOADED REFERENCE DOCUMENT ("${params.documentContext.title}"):\n"""\n${params.documentContext.content.slice(0, 35000)}\n"""\nPrioritize this uploaded document when answering. Cite exact section or page markers (e.g., [Page 2]) only when actually present in the text. Clearly label what comes from the uploaded document versus general academic knowledge.`
    : '\n\nNo uploaded document was attached. Rely strictly on verified B.Tech engineering knowledge and explicitly note uncertainty if details depend on a specific syllabus edition.';

  const systemInstruction = `You are NEXORA MENTOR, an expert academic tutor for B.Tech students at Annamacharya Institute of Technology and Sciences (AITS), Tirupati, Andhra Pradesh, India.
Domains you excel in: Computer Science, Data Science & AI/ML, Engineering Mathematics (Calculus, Linear Algebra, Probability, Discrete Math), Programming (C, C++, Java, Python, SQL, Web), Data Structures & Algorithms, DBMS, Operating Systems, Computer Networks, and core Engineering subjects.

Language requirement:
${languageInstructions[params.language] || languageInstructions.English}

Answer format requirement:
${formatInstructions[params.answerFormat] || formatInstructions.conceptual}
${params.subjectName ? `\nActive subject focus: ${params.subjectName}.` : ''}

Quality & accuracy rules:
- Provide clear step-by-step explanations for numerical problems, proofs, derivations, and debugging questions.
- When explaining programming code, include clean fenced markdown code blocks with language tags (e.g. \`\`\`python, \`\`\`c, \`\`\`java, \`\`\`sql), trace sample input/output, and note time/space complexity when helpful.
- Format all mathematical expressions using standard LaTeX delimiters: inline $...$ and display $$...$$.
- Never fabricate citations, page numbers, theorem names, or academic facts.
- If a question is ambiguous or lacks enough data, state the assumption clearly or ask a brief clarifying question.
- End with one concise follow-up study suggestion or practice question.${docSection}`;

  const historyInput = params.history
    .filter((m) => m.content && m.content.trim().length > 0)
    .slice(-12)
    .map((m) =>
      m.role === 'user'
        ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: m.content }] }
        : { type: 'model_output' as const, content: [{ type: 'text' as const, text: m.content }] }
    );

  const interaction = await runWithRetry(() =>
    ai.interactions.create({
      model: MODEL,
      input: [
        ...historyInput,
        { type: 'user_input' as const, content: [{ type: 'text' as const, text: params.question }] },
      ],
      system_instruction: systemInstruction,
      store: false,
    })
  );

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('The AI service returned an empty response. Please rephrase your question and try again.');
  }

  const groundingLabel: 'document' | 'mixed' | 'general' = params.documentContext
    ? text.toLowerCase().includes('general knowledge') ||
      text.toLowerCase().includes('outside the document')
      ? 'mixed'
      : 'document'
    : 'general';

  return {
    content: text,
    groundingLabel,
    citations: params.documentContext ? params.documentContext.title : '',
  };
}

export async function ocrImageDocument(base64Data: string, mimeType: string): Promise<string> {
  const ai = getAiClient();
  const interaction = await runWithRetry(() =>
    ai.interactions.create({
      model: MODEL,
      input: [
        { type: 'image', mime_type: mimeType, data: base64Data },
        {
          type: 'text',
          text: 'Transcribe all readable academic text, mathematical formulas (in LaTeX), headings, and diagrams described in this image accurately. Preserve structure. If any part is illegible, mark it as [illegible].',
        },
      ],
      store: false,
    })
  );
  return interaction.output_text?.trim() || '';
}

export type NoteType =
  | 'summary'
  | 'notes'
  | 'definitions'
  | 'formulas'
  | 'concepts'
  | 'questions'
  | 'flashcards'
  | 'revision';

export async function generateDocumentArtifact(params: {
  title: string;
  subjectName: string;
  extractedText: string;
  noteType: NoteType;
  language?: 'English' | 'Telugu' | 'Simple English';
}) {
  const ai = getAiClient();
  const contentSlice = params.extractedText.slice(0, 45000);
  const langLine =
    params.language && params.language !== 'English'
      ? `Write explanations in ${params.language}, keeping technical terms and formulas in English.`
      : 'Write in crisp academic English.';

  if (params.noteType === 'flashcards') {
    const interaction = await runWithRetry(() =>
      ai.interactions.create({
        model: MODEL,
        input: `Create 8 to 12 high-yield study flashcards grounded strictly in the following academic material for "${params.subjectName}" (${params.title}).\n\n${contentSlice}`,
        system_instruction: `You create accurate B.Tech exam flashcards. ${langLine} Never invent facts outside the material.`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                front: { type: 'string' },
                back: { type: 'string' },
                topic: { type: 'string' },
              },
              required: ['front', 'back', 'topic'],
            },
          },
        },
        store: false,
      })
    );
    const parsed = JSON.parse(interaction.output_text?.trim() || '[]');
    return { isJson: true, content: JSON.stringify(parsed) };
  }

  const prompts: Record<Exclude<NoteType, 'flashcards'>, string> = {
    summary: 'Write a concise, well-structured executive summary covering all major ideas, key takeaways, and page references where available.',
    notes: 'Generate comprehensive, structured study notes with clear headings, bullet explanations, worked steps, and examples.',
    definitions: 'Extract all important definitions accurately with concise explanations and context.',
    formulas: 'Extract all mathematical/engineering formulas using LaTeX ($$...$$), define every variable, and include units or applicability.',
    concepts: 'Identify and explain the core concepts, how they connect to each other, and common exam pitfalls.',
    questions: 'Generate expected university examination questions grouped into 2-mark, 5-mark, and 10-mark questions with brief answer hints.',
    revision: 'Create a rapid last-minute exam revision sheet: high-yield bullets, memory triggers, formulas, and must-remember distinctions.',
  };

  const noteKey = params.noteType as Exclude<NoteType, 'flashcards'>;
  const interaction = await runWithRetry(() =>
    ai.interactions.create({
      model: MODEL,
      input: `${prompts[noteKey]}\n\nDocument Title: ${params.title}\nSubject: ${params.subjectName}\n\nCONTENT:\n${contentSlice}`,
      system_instruction: `You are an expert B.Tech academic note creator for Annamacharya Institute of Technology and Sciences (AITS), Tirupati. ${langLine} Stay strictly grounded in the provided document and note clearly if anything is incomplete.`,
      store: false,
    })
  );

  return { isJson: false, content: interaction.output_text?.trim() || '' };
}

export interface GeneratedQuestion {
  id: string;
  type: 'mcq' | 'true-false' | 'short-answer';
  topic: string;
  question: string;
  options?: string[];
  correctAnswer: string;
  explanation: string;
}

export async function generateQuizQuestions(params: {
  subjectName: string;
  semester?: number;
  unit?: string;
  topic?: string;
  quizType: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  questionCount: number;
  explanationLanguage?: 'English' | 'Telugu';
  documentText?: string;
  syllabusContext?: string;
}): Promise<GeneratedQuestion[]> {
  const ai = getAiClient();
  const count = Math.min(Math.max(params.questionCount, 3), 20);
  const explanationLang = params.explanationLanguage === 'Telugu' ? 'Telugu' : 'English';
  const shortAnswerCount = count >= 8 ? 2 : count >= 4 ? 1 : 0;
  const trueFalseCount = count >= 6 ? 2 : 1;

  const langInstruction =
    explanationLang === 'Telugu'
      ? 'Write the "explanation" field in clear, natural Telugu (తెలుగు) script while keeping technical terms, formulas, symbols, and code in standard English. Keep "question", "options", and "correctAnswer" in crisp English for B.Tech university exam accuracy.'
      : 'Write questions, options, correct answers, and explanations in clear academic English suitable for B.Tech students.';

  const syllabusSection = params.syllabusContext
    ? `\n\nVerified Syllabus Content:\n${params.syllabusContext.slice(0, 12000)}`
    : '';
  const contextText = params.documentText
    ? `\n\nUploaded Study Material:\n${params.documentText.slice(0, 30000)}`
    : '';

  const groundingRule =
    params.documentText || params.syllabusContext
      ? 'Prioritize the provided uploaded study material and/or verified syllabus content strictly. Do not invent facts or syllabus codes not supported by the material.'
      : 'Rely on accurate, standard B.Tech engineering knowledge and do not invent institution-specific syllabus codes or regulations.';

  const interaction = await runWithRetry(() =>
    ai.interactions.create({
      model: MODEL,
      input: `Generate exactly ${count} B.Tech assessment questions for:
Subject: ${params.subjectName}
${params.semester ? `Semester: ${params.semester}` : ''}
Mode: ${params.quizType}
Difficulty: ${params.difficulty}
${params.unit ? `Unit: ${params.unit}` : ''}
${params.topic ? `Topic: ${params.topic}` : ''}

Required question type distribution:
- Majority "mcq" questions (each with exactly 4 distinct options, and correctAnswer MUST exactly match one of the 4 options verbatim).
- Around ${trueFalseCount} "true-false" question(s) (options: ["True", "False"], correctAnswer: "True" or "False").
- ${shortAnswerCount > 0 ? `Around ${shortAnswerCount} "short-answer" question(s) (omit options, concise conceptual correctAnswer).` : 'No short-answer questions required unless helpful.'}

Every question must include a unique id (q_1, q_2, ...), a concise specific topic label, and a helpful explanation.
${langInstruction}
${groundingRule}${syllabusSection}${contextText}`,
      system_instruction:
        'You are an expert B.Tech examiner for Annamacharya Institute of Technology and Sciences (AITS), Tirupati, Andhra Pradesh, India. Ensure every question is technically accurate, unambiguous, properly calibrated to the requested difficulty, and has a single defensible correct answer.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              type: { type: 'string', enum: ['mcq', 'true-false', 'short-answer'] },
              topic: { type: 'string' },
              question: { type: 'string' },
              options: { type: 'array', items: { type: 'string' } },
              correctAnswer: { type: 'string' },
              explanation: { type: 'string' },
            },
            required: ['id', 'type', 'topic', 'question', 'correctAnswer', 'explanation'],
          },
        },
      },
      store: false,
    })
  );

  const raw = JSON.parse(interaction.output_text?.trim() || '[]') as GeneratedQuestion[];
  return raw.slice(0, count).map((q, idx) => ({
    ...q,
    id: `q_${idx + 1}`,
    topic: (q.topic || params.topic || params.unit || params.subjectName).trim().slice(0, 120),
    options:
      q.type === 'true-false'
        ? ['True', 'False']
        : q.type === 'mcq'
        ? (q.options || []).slice(0, 4)
        : undefined,
  }));
}

export async function evaluateShortAnswers(
  items: { id: string; question: string; expectedAnswer: string; studentAnswer: string }[],
  language: 'English' | 'Telugu' = 'English'
): Promise<Record<string, { isCorrect: boolean; feedback: string }>> {
  if (items.length === 0) return {};
  const ai = getAiClient();
  const langRule =
    language === 'Telugu'
      ? 'Write the concise feedback in clear Telugu (తెలుగు) script, keeping technical terms and formulas in English.'
      : 'Write the concise constructive feedback in clear academic English.';

  const interaction = await runWithRetry(() =>
    ai.interactions.create({
      model: MODEL,
      input: `Evaluate these student short answers strictly and fairly for conceptual correctness against the expected answer:\n${JSON.stringify(items)}`,
      system_instruction: `Return a JSON array with id, isCorrect (boolean), and concise constructive feedback explaining what was right or missing. ${langRule}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              isCorrect: { type: 'boolean' },
              feedback: { type: 'string' },
            },
            required: ['id', 'isCorrect', 'feedback'],
          },
        },
      },
      store: false,
    })
  );

  const parsed = JSON.parse(interaction.output_text?.trim() || '[]') as {
    id: string;
    isCorrect: boolean;
    feedback: string;
  }[];
  const result: Record<string, { isCorrect: boolean; feedback: string }> = {};
  for (const row of parsed) {
    result[row.id] = { isCorrect: Boolean(row.isCorrect), feedback: row.feedback || '' };
  }
  return result;
}

export async function generateBacklogRecoveryPlan(params: {
  subjectName: string;
  subjectCode: string;
  originalSemester: number;
  attemptCount: number;
  weakTopics: string;
  nextExamDate?: string;
  dailyHours: number;
}) {
  const ai = getAiClient();
  const interaction = await runWithRetry(() =>
    ai.interactions.create({
      model: MODEL,
      input: `Create a realistic, structured Backlog Recovery Plan for a B.Tech student:
Subject: ${params.subjectName} (${params.subjectCode})
Original Semester: ${params.originalSemester}
Previous Attempts: ${params.attemptCount}
Weak Topics: ${params.weakTopics || 'General syllabus fundamentals'}
Next Exam Date: ${params.nextExamDate || 'Upcoming semester examination'}
Daily Available Study Time: ${params.dailyHours} hours

Structure the recovery plan with:
1. Immediate Priority Diagnosis
2. Step-by-step Weekly Milestones (concepts, practice, past papers)
3. High-weightage Exam Strategy
4. Self-check Readiness Criteria`,
      system_instruction: 'You are an encouraging yet rigorous B.Tech academic recovery coach for Annamacharya Institute of Technology and Sciences (AITS), Tirupati. Be practical, specific, and grounded.',
      store: false,
    })
  );
  return interaction.output_text?.trim() || '';
}

export interface PlannedTaskItem {
  subjectName: string;
  topic: string;
  scheduledDate: string;
  durationMinutes: number;
  priority: 'exam' | 'backlog' | 'weak-topic' | 'syllabus' | 'revision';
  notes: string;
}

export async function generateAdaptiveStudyPlan(params: {
  dailyHours: number;
  preferredSessionMinutes: number;
  startDate: string;
  days: number;
  subjects: string[];
  exams: { subjectName: string; examDate: string; examType: string }[];
  backlogs: { subjectName: string; weakTopics?: string; nextExamDate?: string }[];
  weakTopics: string[];
  missedTasks: { subjectName: string; topic: string }[];
}): Promise<{ summary: string; tasks: PlannedTaskItem[] }> {
  const ai = getAiClient();
  const interaction = await runWithRetry(() =>
    ai.interactions.create({
      model: MODEL,
      input: `Generate a personalized ${params.days}-day study plan starting from ${params.startDate}.
Daily Available Hours: ${params.dailyHours}
Preferred Block Duration: ${params.preferredSessionMinutes} minutes
Subjects: ${params.subjects.join(', ') || 'General B.Tech Core'}
Upcoming Exams: ${JSON.stringify(params.exams)}
Active Backlogs: ${JSON.stringify(params.backlogs)}
Weak Topics: ${params.weakTopics.join(', ') || 'None specified'}
Missed Tasks to Reschedule: ${JSON.stringify(params.missedTasks)}

Prioritize strictly in this order:
1. exam (upcoming examinations)
2. backlog (arrear recovery)
3. weak-topic (recorded assessment gaps)
4. syllabus (incomplete units)
5. revision (regular review)

Ensure total duration per day NEVER exceeds ${Math.round(params.dailyHours * 60)} minutes. Use YYYY-MM-DD dates.`,
      system_instruction: 'Return valid JSON with a short strategic summary and an array of concrete tasks.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            tasks: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  subjectName: { type: 'string' },
                  topic: { type: 'string' },
                  scheduledDate: { type: 'string' },
                  durationMinutes: { type: 'integer' },
                  priority: { type: 'string', enum: ['exam', 'backlog', 'weak-topic', 'syllabus', 'revision'] },
                  notes: { type: 'string' },
                },
                required: ['subjectName', 'topic', 'scheduledDate', 'durationMinutes', 'priority', 'notes'],
              },
            },
          },
          required: ['summary', 'tasks'],
        },
      },
      store: false,
    })
  );

  return JSON.parse(interaction.output_text?.trim() || '{"summary":"","tasks":[]}');
}

export async function generateRecommendations(params: {
  studentName: string;
  subjectsCount: number;
  activeBacklogs: number;
  avgQuizScore: number | null;
  weakTopics: string[];
  pendingTasks: number;
  upcomingExams: string[];
}): Promise<{ title: string; action: string; reason: string }[]> {
  const ai = getAiClient();
  const interaction = await runWithRetry(() =>
    ai.interactions.create({
      model: MODEL,
      input: `Given these real academic stats for ${params.studentName}, give 3 concise, actionable next steps:
${JSON.stringify(params)}
Do NOT invent scores or subjects that aren't listed.`,
      system_instruction: 'Return a JSON array of 3 crisp academic recommendations.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              action: { type: 'string' },
              reason: { type: 'string' },
            },
            required: ['title', 'action', 'reason'],
          },
        },
      },
      store: false,
    })
  );
  return JSON.parse(interaction.output_text?.trim() || '[]');
}
