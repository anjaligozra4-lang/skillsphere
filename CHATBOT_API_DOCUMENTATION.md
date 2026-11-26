# SkillSphere Chatbot API

Base URL is the existing FastAPI origin. All paths below are relative to it.

## `POST /api/chat`

Role-aware assistant for Guest, Candidate, Recruiter, and Admin. Authentication is optional; a valid existing JWT determines the role. Candidate private data is only supplied for a signed-in Candidate.

Request:

```json
{
  "message": "Resume kaise upload karu?",
  "conversation_id": "chat-session-id",
  "history": [
    {"role": "user", "content": "I am updating my resume."},
    {"role": "assistant", "content": "Which role are you targeting?"}
  ]
}
```

- `message`: required, 1–2000 characters.
- `conversation_id`: optional opaque client id, 1–80 characters. Generated when omitted.
- `history`: optional, up to 20 validated turns; the latest 12 are considered for the model.

Response:

```json
{
  "reply": "You can upload it from the Resume section of your Candidate dashboard.",
  "timestamp": "2026-11-19T12:00:00Z",
  "conversation_id": "chat-session-id",
  "detected_language": "Hinglish",
  "detected_intent": "resume",
  "confidence": 0.94
}
```

Provider/configuration failures return a clear `502` or `503`; rate limiting returns `429` with `Retry-After`. Empty and oversized messages are rejected by request validation. The API never returns an API key.

## `POST /api/candidate/chat`

Legacy Candidate-only endpoint. Requires Candidate JWT. Request accepts `message` and optional `conversation_id`; response uses the same metadata envelope. Candidate identity and private context are derived server-side.

## `GET /api/candidate/chat/history?limit=50&offset=0`

Candidate-only persistent chat history. `limit` is 1–200; `offset` is 0–1,000,000. Results are ordered chronologically within each page. Other roles receive `403`.

## `DELETE /api/candidate/chat/history`

Candidate-only deletion of the signed-in Candidate's history. No user id is accepted from the caller.

## `GET /api/chatbot/health`

Unauthenticated readiness status. Returns `status`, configured provider name, and `ai_configured` boolean. Does not probe the provider or return model keys, credentials, prompts, or database details.

## Existing Candidate-only APIs retained

- `GET /api/candidate/applications/tracking`
- `GET /api/candidate/notifications`
- `POST /api/candidate/notifications/{notification_id}/read`
- `POST /api/candidate/notifications/mark-all-read`

These remain protected by the existing Candidate role dependency.
