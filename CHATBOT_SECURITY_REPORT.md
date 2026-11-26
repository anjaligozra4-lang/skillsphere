# SkillSphere Chatbot Security Report

## Controls verified in code

- Existing JWT verification and role dependencies are reused.
- Candidate-only tracking, notification, and persistent chat APIs require the Candidate role.
- Candidate context is queried from the authenticated Candidate relationship; Admin, Recruiter, and Guest calls do not invoke the candidate-context service.
- History endpoints do not accept a user or candidate id.
- Pydantic validates message length (1–2000), history length (at most 20 turns), turn role, and turn content length.
- Provider API keys are read by backend settings and sent only from backend HTTP requests. Health responses omit keys and model identifiers.
- Provider error responses exposed to the caller are sanitized. Provider logs redact the Gemini key in provider error bodies.
- React renders chatbot content as text; the component does not render model output as HTML.
- Recent non-Candidate history is bounded and explicitly treated as untrusted prompt context.
- Chat endpoints use the existing database rate-limit table: 30 requests per account or Guest client IP per minute, with HTTP 429 and `Retry-After`.
- No new dependency, migration, production configuration, or deployment change was made.

## Remaining considerations

- Guest IP rate limiting uses the forwarded client address convention already used by the application. Deployments must configure trusted proxies correctly.
- Candidate chat messages are persisted as plain text in the existing table. Access is Candidate-scoped; existing database-at-rest controls remain the deployment's responsibility.
- Language and intent detection are labels, not authorization controls. Role checks remain independent of message text or detected intent.
- Rate limiting uses the existing SQL table and therefore adds one small read/write to a chat request. Verify limits against expected usage before deployment.
- Provider calls can incur cost and are subject to the configured provider's availability and retention policy. Gemini requests set `store: false`.

## Secrets

No secret values were read, printed, added to source, or included in documentation.
