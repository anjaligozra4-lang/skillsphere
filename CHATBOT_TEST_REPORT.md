# SkillSphere Chatbot Test Report

## Test environment

- Backend tests use the pytest fixture in `backend/tests/conftest.py`, which creates an isolated temporary SQLite database and overrides FastAPI's database dependency.
- AI-provider calls are mocked in automated tests; no paid Gemini request is made by the test suite.
- Production database and live website are not used.

## Coverage in repository

- Existing backend chatbot tests cover Gemini Interactions request construction, dynamic provider invocation, provider failures, Candidate history, application tracking, notifications, Candidate isolation, and role-based access.
- Added language tests cover English, informal English, Hindi/Hinglish, Punjabi Gurmukhi, Roman Punjabi, normalization, follow-up intent carryover, metadata, health secrecy, and rate limiting.
- Existing frontend App tests cover the global widget, candidate and non-Candidate role behavior, avoiding candidate-only calls for Admin, and message submission.
- Updated frontend chatbot test asserts a conversation identifier and bounded history are sent.

## Final execution results

- Backend full suite: **82 passed**, using isolated temporary SQLite fixtures; 5 existing SWIG deprecation warnings.
- Final chatbot-focused backend rerun after the last validation/prompt edits: **32 passed** across `test_chatbot_language.py` and `test_candidate_chatbot.py`.
- Frontend full suite: **41 passed** across 6 test files.
- Frontend production build: **passed** with Vite 6.4.5; Vite emitted a large JavaScript chunk advisory (1.34 MB minified).
- Initial runs surfaced language-intent edge cases and a pagination expectation. These were corrected, and the full relevant suites passed afterward.
- No Gemini API call, production database, or live website was used during testing.

## Manual smoke-test examples

| Message | Expected language | Expected intent |
| --- | --- | --- |
| `Hello` | English | greeting |
| `Hi bro` | English | greeting |
| `Mujhe job chahiye` | Hinglish | job_search |
| `Resume kaise upload karu?` | Hinglish | resume |
| `Meri profile kaise update hogi?` | Hinglish | profile |
| `Login nahi ho raha` | Hinglish | login |
| `Bhai help kar do` | Hinglish | help |
| `How to apply for a job?` | English | job_application |
| ਮੈਨੂੰ ਨੌਕਰੀ ਚਾਹੀਦੀ ਹੈ | Punjabi | job_search |
| `Menu naukri chahidi` | Punjabi (Roman) | job_search |

Labels are best-effort metadata; the configured AI produces the natural-language answer.
