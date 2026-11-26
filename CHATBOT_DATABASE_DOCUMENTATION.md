# SkillSphere Chatbot Database Notes

## Existing chatbot tables

### `candidate_chat_messages`

- `id`: primary key.
- `candidate_id`: indexed foreign key to `candidates.id`, cascade delete.
- `role`: `user` or `assistant`.
- `content`: message text.
- `created_at`: indexed timestamp.

The API resolves `candidate_id` from the authenticated user and scopes all history reads and deletes to that Candidate. Pagination uses `limit` and `offset` and a descending database query reversed into chronological page order.

### `auth_rate_limits`

Existing shared table reused under `chatbot_user` and `chatbot_guest` scopes. It stores an account id or bounded client IP identifier, start of the window, and attempt count. Chat requests are limited to 30 per user/IP per minute. No credential, message text, or Candidate PII is stored in this table.

## Database selection and safety

- Runtime database selection is performed by `backend/app/core/config.py` and `backend/app/database.py`.
- Local defaults use MySQL; a configured database URL supports deployed PostgreSQL.
- `backend/tests/conftest.py` creates a new SQLite database under pytest's temporary directory for each test fixture. Test requests override FastAPI's database dependency to use it.
- No `.env` contents or live database identity were read. No production database was connected to, migrated, or modified.
- This change adds no table and requires no new migration. Existing chatbot tables are already represented by the repository's chatbot migration.

## Retention

Candidate history is deleted only through the authenticated Candidate history-clear endpoint or normal Candidate cascade deletion. No new retention schedule was introduced.
