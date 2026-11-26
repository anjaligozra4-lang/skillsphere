# SkillSphere Chatbot Local and Deployment Guide

## Local setup

1. In `backend/.env`, set `AI_PROVIDER=gemini` and add the backend-only `GEMINI_API_KEY`. Optionally set `AI_MODEL`; if omitted, the backend default is `gemini-3.8-flash`.
2. Keep all credentials out of `frontend/.env`, browser code, and version control.
3. Start the backend using the existing development instructions, for example from `backend`:

   ```powershell
   python -m uvicorn app.main:app --reload --port 8001
   ```

4. Start the Vite frontend using the repository's configured frontend port from `frontend`:

   ```powershell
   npm.cmd run dev
   ```

5. Open the floating Copilot, send a message, and check `GET /api/chatbot/health` for non-secret configuration readiness.

## Configuration

- Required for Gemini: `AI_PROVIDER=gemini`, `GEMINI_API_KEY=<secret>`.
- Optional: `AI_MODEL=<provider-supported-model>`.
- Existing `AI_API_KEY` compatibility remains for older installations and other provider flows. A configured `GEMINI_API_KEY` does not require `AI_API_KEY`.
- Restart the backend after environment changes.

## Deployment checklist

- Keep production deployment under the existing release process; this work was not deployed.
- Set `AI_PROVIDER`, `GEMINI_API_KEY`, and optional `AI_MODEL` in the backend secret manager only.
- Keep the existing frontend origin in backend CORS configuration.
- Ensure a database migration deployment is not required for this incremental change; existing chatbot tables and the shared rate-limit table are reused.
- Configure trusted reverse proxies so guest IP rate limiting receives the intended address.
- Confirm `/health` and `/api/chatbot/health` after deployment. The chatbot health route checks configuration, not provider connectivity.
- Smoke-test a Guest question, a Candidate question, and role boundaries in staging before releasing.

## Troubleshooting

- `503`: backend provider/key configuration is missing or the provider is not configured.
- `502`: provider request failed; inspect backend logs for the sanitized provider status.
- `429`: per-user or per-IP quota was exceeded; honor `Retry-After`.
- `401`/`403` on `/api/candidate/*`: sign in as a Candidate; private endpoints intentionally reject other roles.
- If frontend changes are not visible, restart Vite and hard-refresh the browser to clear stale CSS/JS.
