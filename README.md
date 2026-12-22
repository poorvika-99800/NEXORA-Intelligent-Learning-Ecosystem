# NEXORA — Intelligent Learning Ecosystem

**Your Potential. Your Pace. Your Future.**

AI-powered personalized academic learning and student performance management platform built for B.Tech students at **Annamacharya Institute of Technology and Sciences (AITS), Tirupati, Andhra Pradesh, India**.

## Key Modules
- **Authentication & Onboarding**: Google Sign-In, Email/Password registration, Forgot Password, role isolation (Student / Administrator), and personalized onboarding.
- **Personalized Overview Dashboard**: Live academic KPIs, today's agenda, Recharts subject performance, weak topics, upcoming exams, activity feed, and Gemini-powered study recommendations.
- **NEXORA AI Mentor**: Server-side Gemini integration with 2/5/10-mark exam answer formats, conceptual & beginner modes, English / Telugu / Simple English support, math equations (KaTeX), code formatting, and document-grounded citations.
- **Learning Library**: Upload PDF, DOCX, TXT, and images with server-side extraction & OCR, metadata editing, interactive flashcards, and 8 AI asset generators.
- **Quiz Studio**: Adaptive MCQ, True/False, and Short Answer quizzes with exam timer, question navigation, server-side answer evaluation, weak topic detection, and XP rewards.
- **My Subjects & Academic Intelligence**: Syllabus unit tracking, internal/external marks ledger (distinguishing self-reported vs verified official results), and SGPA/CGPA calculations.
- **Backlog Recovery**: Arrear tracker with AI-generated step-by-step recovery plans and progress monitoring.
- **Adaptive Study Planner**: Prioritizes upcoming exams, backlogs, weak topics, incomplete syllabus, and revision within daily available hours.
- **Focus Space & Achievements**: Distraction-free Pomodoro sanctuary persisting sessions to Firestore, paired with XP levels, streaks, and deduplicated achievement badges.
- **Administrator Console**: Protected admin dashboard for students, branches, regulations, academic years, semesters, official subjects, exam calendar, announcements, and audit logs. Private student mentor chats remain strictly inaccessible to admins.

## Local Setup & Environment Variables
1. Copy `.env.example` to `.env` and configure:
   - `GEMINI_API_KEY`: Gemini API key (server-side only).
   - `APP_URL`: Deployed application URL.
2. Ensure `firebase-applet-config.json` points to your Firebase project and Firestore database ID.
3. In Firebase Console:
   - Enable **Google** and **Email/Password** under *Authentication > Sign-in method*.
   - Deploy `firestore.rules` (and configure Storage rules if storing raw binaries in Firebase Storage).
4. Install dependencies and start:
   ```bash
   npm install
   npm run dev
   ```
5. Build for production:
   ```bash
   npm run build
   npm start
   ```

## Security Notes
- Gemini API calls execute exclusively on the Express backend (`/api/*`) authenticated via Firebase ID token verification.
- Firestore security rules enforce strict owner isolation, immutable quiz attempts, deterministic achievement IDs, and prevent self-assigned admin privileges.
- Review and customize `firestore.rules` before broad production deployment.
