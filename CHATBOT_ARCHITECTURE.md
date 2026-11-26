# SkillSphere Chatbot Architecture

## Request flow

1. The single global React widget sends a bounded user message, recent conversation turns, and an ephemeral conversation identifier through the shared Axios API client.
2. FastAPI validates request sizes and authenticates an optional JWT for `/api/chat`. The dedicated Candidate endpoint continues to require the Candidate role.
3. A database-backed rate limit is applied per authenticated user or Guest IP using the existing `auth_rate_limits` table and a chatbot-specific scope.
4. The lightweight language/intent analyzer normalizes Unicode, spacing, common chat abbreviations, and informal spellings. It returns best-effort labels and can carry intent into short follow-up turns.
5. Candidate messages use recent server-persisted turns and verified context from that Candidate's own database records. Other roles receive only their role instruction and bounded conversation history from the request.
6. The service calls the configured AI provider. Gemini uses `POST https://generativelanguage.googleapis.com/v1beta/interactions` with `GEMINI_API_KEY` in a backend-only header, `store: false`, and a configurable model. The current configured default in code is `gemini-3.8-flash`.
7. The response includes reply text, UTC timestamp, conversation id, detected language, detected intent, and confidence. Provider errors return sanitized HTTP errors; detailed provider status is logged without returning credentials.

## Modules

- `frontend/src/components/CandidateChatbot.jsx`: UI, transient history, role-aware controls, candidate application/notification tabs.
- `backend/app/chatbot_router.py`: request validation, role routing, health, history pagination, rate limiting, and response metadata.
- `backend/app/chatbot_language.py`: pure normalization, language and intent analysis.
- `backend/app/chatbot_service.py`: candidate context, persistent Candidate history, role-safe prompt assembly, and external provider call.
- `backend/app/models.py`: existing `CandidateChatMessage` and shared `AuthRateLimit` models.

## Context and privacy

- Candidate private data is obtained from the authenticated user relationship on the server; caller-supplied user IDs are not accepted.
- Candidate history is selected by the server-resolved Candidate id.
- Guest, Recruiter, and Admin prompts never include the Candidate context object.
- Non-Candidate request history is capped at 12 turns for prompting and treated as untrusted content, never as policy instructions.
- Gemini interactions are requested with `store: false`; no API key is sent to the browser.

## Design decisions

- The language/intent analyzer is a small deterministic metadata layer. It does not supply normal successful replies, which continue to come from Gemini.
- No NLP package or new runtime dependency was introduced.
- The Interactions API request shape and current example model are documented in Google's [Gemini API getting started guide](https://ai.google.dev/gemini-api/docs/get-started).
- The application uses the existing rate-limit table instead of adding an in-memory or non-shared limiter.
- Existing Candidate message persistence remains intact. No new conversation tables or schema changes were needed.
