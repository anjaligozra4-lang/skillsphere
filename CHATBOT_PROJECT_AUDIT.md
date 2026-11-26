# SkillSphere Chatbot Project Audit

## Baseline

- Repository: existing SkillSphere project; no live website URL was supplied in the prompt.
- Baseline branch: `main`.
- Baseline revision observed before chatbot gap work: `077debb`.
- The working tree already contained unrelated and prior chatbot changes. Those were preserved. No branch switch, commit, push, production deployment, or production database operation was performed.
- Runtime `.env` values were not read or included in this report.

## Existing Architecture

### Frontend

- React 19, JavaScript, Vite 6, React Router 7, and a shared CSS stylesheet.
- `frontend/src/main.jsx` mounts `App` inside `BrowserRouter` and `AuthProvider` and imports `styles.css`.
- `frontend/src/App.jsx` owns navigation, public pages, and Candidate, Recruiter, and Admin dashboards. The floating `CandidateChatbot` is mounted once at the application root.
- `frontend/src/api.js` centralizes API requests and auth headers.
- `frontend/src/components/CandidateChatbot.jsx` sends user messages to `/api/chat`, holds recent turns in memory, and for candidates loads persistent history, application tracking, and notifications through candidate-only APIs.

### Backend

- FastAPI 0.115.12, Pydantic Settings, SQLAlchemy 2, and Alembic.
- `backend/app/main.py` registers the existing business routers plus the role-aware assistant and candidate chatbot routers.
- `backend/app/api.py` validates existing JWT access tokens and role access. Optional authentication is used by the public assistant endpoint.
- `backend/app/chatbot_router.py` implements `/api/chat` plus candidate-only `/api/candidate/chat`, history, tracking, and notification APIs.
- `backend/app/chatbot_service.py` builds candidate-owned application context, persists candidate chat messages, and calls the configured external AI provider. Gemini uses the Interactions API and backend environment configuration.
- `backend/app/core/config.py` loads backend `.env` settings. Gemini supports `GEMINI_API_KEY`; legacy shared `AI_API_KEY` compatibility remains.

### Database and migrations

- SQLAlchemy models follow the existing `User`, `Candidate`, and application relationship conventions.
- The configured runtime database is selected from settings: local MySQL defaults or a configured database URL (including PostgreSQL deployments).
- Alembic is configured under `backend/alembic`.
- Candidate chat messages and notifications already have a migration and candidate foreign-key isolation.
- Backend tests use a new temporary SQLite database under pytest `tmp_path`; test schema creation is isolated. No runtime database identity or credentials were inspected.

### Authentication and authorization

- Existing JWT authentication remains authoritative.
- Candidate application, notification, and chat history endpoints require Candidate role and derive candidate identity from the authenticated user.
- `/api/chat` supports Guest, Candidate, Recruiter, and Admin. Candidate private context is assembled only for the authenticated Candidate branch; other roles receive no candidate context.

### Deployment configuration

- Frontend has `frontend/vercel.json` SPA rewrites and a Vite production build script.
- Backend settings include production database/JWT guards and CORS configuration. No backend Render manifest or container build file was found in the inspected repository paths.
- `/health` is the existing application health check. A chatbot-specific non-secret readiness endpoint was missing at audit time.

## Existing functionality to preserve

- Login, registration, JWT role checks, candidate resume/profile management, job search/applications, recruiter hiring workflows, Admin management, interview and notification flows.
- Existing candidate chat history, application tracking, and unread notifications.
- Backend-only AI credentials and role-specific private data boundaries.

## Gaps found and addressed

- No explicit normalization, language detection, intent metadata, confidence, or short follow-up intent carryover.
- Chat responses lacked `conversation_id`, language, intent, and confidence metadata.
- No chatbot readiness endpoint.
- Chat endpoints had no chatbot-specific rate limit.
- Candidate history only accepted a limit, without offset pagination.

The implementation adds a lightweight best-effort language/intent analyzer without replacing Gemini response generation, a safe readiness endpoint, database-backed request throttling using the existing rate-limit table, response metadata, and offset pagination.

## Remaining limitations

- Detection is best-effort and covers common English, Hindi/Hinglish, Punjabi (Gurmukhi and Roman), and selected Unicode scripts. Gemini remains the response generator; this is not a claim of full fluency in every language.
- Guest/Admin/Recruiter conversation turns are held in frontend memory and passed as bounded, untrusted context. Persistent history is currently Candidate-only.
- Chatbot readiness reports configuration presence; it does not make a live paid provider request.
- The pasted source prompt ends mid-sentence in its Git workflow section. Its incomplete commit/PR steps were not inferred. The user's prior no-commit/no-push instruction was respected.
