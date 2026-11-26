# SkillSphere — Help & Support Ticket System Documentation

This document describes the architecture, database models, API endpoints, role permissions, ticket workflow, security controls, and testing procedures for the Help & Support Ticket System implemented in SkillSphere.

---

## 1. System Overview & Architecture

The Help & Support ticket system provides end-to-end customer support for SkillSphere candidates and recruiters, with oversight, triaging, assignment, and resolution tools for platform administrators.

### Core Architecture Principles:
- **Strict Role & Ownership Isolation**: Candidates and recruiters can only view, track, and reply to their own tickets. Tickets cannot be accessed across account boundaries.
- **Backend-Derived Identity**: All authorizations derive identity strictly from the authenticated JWT session (`current_user`). No user ID or role parameter from the client is ever trusted.
- **Auditable Status Workflow**: Validated transitions (`open` &rarr; `in_progress` &rarr; `resolved` &rarr; `closed`) with recorded timestamps (`created_at`, `updated_at`, `resolved_at`, `closed_at`).
- **Interactive Conversation Thread**: Tickets support a chronological back-and-forth conversation between the user and support staff, including admin replies and optional attachments.
- **Secure File Attachments**: Enforces MIME validation, file extension checks, magic-byte inspection, size restrictions (max 5 MB), safe UUID-based storage, and authenticated download streaming to eliminate path traversal and unauthorized public exposure.
- **Copilot Chatbot Entry Point**: SkillSphere Copilot detects support inquiries (e.g., "report a bug", "login problem", "I have a problem", "contact support") and routes users directly to `/support`.

```
[Candidate / Recruiter UI]              [SkillSphere Copilot]
         │                                       │
         ▼                                       ▼
  /support & tabs ───────────────► /api/support/tickets ◄─── Intent Routing
         │                                       │
         ▼                                       ▼
  FastAPI Support Router ─────────► Support Service (Auth + Validation)
         │                                       │
         ▼                                       ▼
  PostgreSQL / SQLAlchemy ────────► Storage (Safe UUID Attachments)
         ▲
         │
  /admin (Support Management) ────► Live Metric Counters & Staff Assign
```

---

## 2. Database Models & Alembic Migration

### Migration Details:
- **Migration File**: `backend/alembic/versions/d4a8e3f12c09_add_support_ticket_system.py`
- **Revision ID**: `d4a8e3f12c09`
- **Down Revision**: `c3f9a2d41b08`

### Schema:

#### 1. `support_tickets`
| Column | Type | Constraints / Defaults | Description |
| :--- | :--- | :--- | :--- |
| `id` | Integer | Primary Key, Auto-increment | Unique ticket identifier |
| `ticket_number` | String(32) | Unique, Indexed, Not Null | Formatted ID: `TCK-YYYYMMDD-XXXX` |
| `user_id` | Integer | ForeignKey(`users.id`, CASCADE), Indexed | Creator user ID |
| `user_role` | String(32) | Indexed, Not Null | Role at creation (`candidate`, `recruiter`) |
| `subject` | String(255) | Not Null | Ticket summary (min 3, max 255 chars) |
| `category` | String(64) | Indexed, Not Null | One of 11 valid categories |
| `description` | Text | Not Null | Detailed problem statement (min 10 chars) |
| `priority` | String(32) | Default: `"medium"`, Indexed | `"low"`, `"medium"`, `"high"`, `"urgent"` |
| `status` | String(32) | Default: `"open"`, Indexed | `"open"`, `"in_progress"`, `"resolved"`, `"closed"` |
| `assigned_admin_id` | Integer | ForeignKey(`users.id`, SET NULL), Nullable | Assigned support staff user |
| `attachment_url` | String(1000) | Nullable | Authenticated retrieval route |
| `attachment_filename`| String(255) | Nullable | Original uploaded filename |
| `attachment_stored_filename` | String(255) | Nullable | Internal sanitized UUID filename |
| `attachment_mime_type` | String(100) | Nullable | MIME type (e.g., `image/png`, `application/pdf`) |
| `attachment_file_size` | Integer | Nullable | File size in bytes (max 5 MB) |
| `created_at` | DateTime | Indexed, Default: `utc_now` | Submission timestamp |
| `updated_at` | DateTime | Default: `utc_now`, onupdate | Last activity timestamp |
| `resolved_at` | DateTime | Nullable | When ticket was marked resolved |
| `closed_at` | DateTime | Nullable | When ticket was closed |

#### 2. `support_ticket_messages`
| Column | Type | Constraints / Defaults | Description |
| :--- | :--- | :--- | :--- |
| `id` | Integer | Primary Key, Auto-increment | Unique message ID |
| `ticket_id` | Integer | ForeignKey(`support_tickets.id`, CASCADE), Indexed | Parent ticket |
| `sender_id` | Integer | ForeignKey(`users.id`, CASCADE), Indexed | Author user ID |
| `sender_role` | String(32) | Indexed, Not Null | Author role (`candidate`, `recruiter`, `admin`) |
| `message` | Text | Not Null | Message body (max 5,000 chars) |
| `attachment_url` | String(1000) | Nullable | Authenticated attachment route |
| `attachment_filename`| String(255) | Nullable | Original uploaded filename |
| `attachment_stored_filename` | String(255) | Nullable | Internal sanitized UUID filename |
| `attachment_mime_type` | String(100) | Nullable | MIME type |
| `attachment_file_size` | Integer | Nullable | File size in bytes |
| `created_at` | DateTime | Indexed, Default: `utc_now` | Timestamp of message |

---

## 3. Valid Categories & Priorities

### Categories (11 Platform Categories):
1. `Account & Login`
2. `Profile`
3. `Jobs`
4. `Job Applications`
5. `Resume`
6. `Recruiter`
7. `Assessments`
8. `Interview`
9. `Chatbot / AI`
10. `Technical Issue`
11. `Other`

### Priorities:
- `low`: Informational questions, general advice.
- `medium`: Default standard support requests.
- `high`: Assessment difficulties, interview scheduling blocks.
- `urgent`: Critical issues preventing login or job application submission.

---

## 4. API Endpoints Reference

All endpoints require a valid JWT Bearer token via `Authorization: Bearer <token>`.

### User Support Endpoints (`/api/support`)
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/support/categories` | Public / Authenticated | Returns lists of categories, priorities, and statuses. |
| `POST` | `/api/support/tickets` | Candidate, Recruiter, Admin | Creates a new support ticket. Supports `multipart/form-data` and `application/json`. |
| `GET` | `/api/support/tickets` | Candidate, Recruiter, Admin | Paginated list of tickets owned by the current user. Filters: `status`, `category`, `search`, `page`, `limit`. |
| `GET` | `/api/support/tickets/{id}` | Owner or Admin | Retrieves ticket details and all conversation messages. |
| `POST` | `/api/support/tickets/{id}/messages` | Owner or Admin | Posts a reply. Disallowed if ticket is closed. Auto-advances `open` &rarr; `in_progress` on admin reply. |
| `PATCH` | `/api/support/tickets/{id}/close` | Owner or Admin | Closes the ticket and records `closed_at`. |
| `PATCH` | `/api/support/tickets/{id}/reopen` | Owner or Admin | Reopens a resolved or closed ticket into `in_progress`. |
| `GET` | `/api/support/tickets/{id}/attachments/{filename}` | Owner or Admin | Authenticated streaming of attachment files with traversal protection. |

### Admin Management Endpoints (`/api/support/admin`)
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/support/admin/metrics` | Admin only | Returns live counts for `total_tickets`, `open_tickets`, `in_progress_tickets`, `resolved_tickets`, `closed_tickets`, and `urgent_tickets`. |
| `GET` | `/api/support/admin/tickets` | Admin only | Searchable, filterable list of all user tickets with user identity and timestamps. |
| `GET` | `/api/support/admin/staff` | Admin only | List of active platform administrators available for ticket assignment. |
| `PATCH` | `/api/support/admin/tickets/{id}/status` | Admin only | Updates ticket status (`open`, `in_progress`, `resolved`, `closed`). |
| `PATCH` | `/api/support/admin/tickets/{id}/priority` | Admin only | Updates priority (`low`, `medium`, `high`, `urgent`). |
| `PATCH` | `/api/support/admin/tickets/{id}/assign` | Admin only | Assigns or unassigns ticket to an administrator. |

---

## 5. Security & Privacy Controls

1. **Strict Ownership Guard**:
   - Every user endpoint checks `ticket.user_id == current_user.id`.
   - Access attempts to other users' tickets immediately return `403 Forbidden`.
   - Ticket lists are filtered server-side by `WHERE user_id = :current_user_id`.
2. **Safe File Uploads**:
   - File extensions are restricted to `.png`, `.jpg`, `.jpeg`, `.webp`, and `.pdf`.
   - MIME types must match the file extension.
   - Magic bytes are validated:
     - PDF: starts with `%PDF-`
     - JPEG: starts with `\xff\xd8\xff`
     - PNG: starts with `\x89PNG\r\n\x1a\n`
     - WEBP: starts with `RIFF` and byte 8..12 equals `WEBP`
   - File size capped at 5 MB (`413 Payload Too Large` on overflow).
   - Filenames are randomized with UUIDs on disk (`tck_<uuid16>.<ext>`) to prevent directory traversal (`../`).
3. **Authenticated Download Endpoint**:
   - Attachments cannot be accessed via static public URLs.
   - The attachment download route checks ownership or admin privileges before returning the file stream.

---

## 6. Frontend UI Components

### 1. `SupportCenter.jsx` (`/support` and dashboard tabs)
- **Ticket List**: Shows Ticket ID, Subject, Category badge, Priority pill, Status badge, and Updated timestamp.
- **Quick Status Tabs**: Filter by All, Open, In Progress, Resolved, or Closed.
- **Search & Filter Bar**: Instant search across ID and Subject, plus category dropdown.
- **Create Ticket Modal**: Required-field validation, category select, priority select, description textarea, and file picker with client-side type/size feedback.
- **Ticket Detail & Conversation Modal**: Displays original request post, message thread (user vs. admin bubbles), attachment download links, and dynamic reply footer.
- **Closed Ticket Handling**: Disables replies and displays a prompt to reopen the ticket if further help is needed.

### 2. `AdminSupportManagement.jsx` (`/admin#admin-support` and `/support` for admins)
- **5 Metric Cards**: Live database counts for Total, Open, In-Progress, Resolved, and Closed.
- **Multi-Filter Bar**: Search by Ticket #, Subject, User Name, or Email; filter by Status, Category, Priority, and User Role.
- **Inline Triage**: Admin can change ticket priority, status, and staff assignment directly from the table rows.
- **Resolution & Reply Modal**: Complete audit trail, status action buttons ("Set In-Progress", "Resolve", "Close", "Reopen"), and official admin response composer.

### 3. Navigation Links
- Added "Support" link in the top navigation bar for all authenticated sessions.
- Candidate workspace sidebar includes "Help & Support" (`#candidate-support`).
- Recruiter workspace sidebar includes "Help & Support" (`#recruiter-support`).
- Admin workspace sidebar includes "Support Management" (`#admin-support`).

---

## 7. Verification & Test Results

### 1. Backend Pytest Suite:
- **Command**: `pytest`
- **Result**: `91 passed, 5 warnings in 79.35s` (100% passing)
- **New Tests Added** (`backend/tests/test_support_tickets.py`):
  - `test_create_ticket_validation`: Rejects short subject, invalid category, and short description.
  - `test_create_and_list_ticket_success`: Verifies `TCK-` ID format, `open` status, and candidate notification.
  - `test_ticket_ownership_isolation`: Enforces `403 Forbidden` when Candidate B tries to read, reply to, or list Candidate A's tickets.
  - `test_recruiter_ticket_flow`: Confirms recruiter ticket creation and listing.
  - `test_admin_support_management_and_metrics`: Verifies live metrics, admin search/filters, and auto-transition to `in_progress` on admin reply.
  - `test_ticket_status_workflow_and_closure`: Tests close action, reply rejection on closed tickets (`400 Bad Request`), reopen action, and resolution.
  - `test_admin_priority_and_assignment`: Tests updating priority and assigning to an admin staff user.
  - `test_attachment_validation_and_download`: Tests rejection of disallowed extensions, valid PNG storage, and access-controlled downloads.
  - `test_unauthenticated_requests_rejected`: Confirms `401 Unauthorized` for missing tokens.

### 2. Frontend Vitest Suite:
- **Command**: `npx vitest run`
- **Result**: `7 test files passed, 49 tests passed` (100% passing)
- **New Tests Added** (`frontend/src/components/SupportCenter.test.jsx`):
  - Renders Support Center header, action button, and ticket list.
  - Opens create ticket modal, validates required fields, and submits `FormData`.
  - Opens ticket conversation, renders message history, and sends a user reply.
  - Allows user to close and reopen a ticket.
  - Renders Admin Support Management with 5 metric cards and inline status selector.

### 3. Production Build:
- **Command**: `npm run build`
- **Result**: `✓ built in 2.74s` without any syntax or bundling errors.

---

## 8. Instructions to Test Locally

### 1. Run the Backend:
```bash
cd backend
.\.venv\Scripts\activate
uvicorn app.main:app --reload --port 8000
```

### 2. Run the Frontend:
```bash
cd frontend
npm run dev
```

### 3. Testing Candidate Support Flow:
1. Navigate to `http://localhost:5173/login` and log in as a candidate (or register a new candidate account).
2. Click **Support** in the top navigation bar or **Help & Support** in the candidate sidebar.
3. Click **+ Create New Ticket**.
4. Fill out the form:
   - Subject: `Cannot connect camera for video interview`
   - Category: `Interview`
   - Priority: `High`
   - Description: `When joining the LiveKit room, my webcam does not initialize.`
   - Optional: Attach a screenshot (`.png` or `.jpg`).
5. Click **Submit Ticket**.
6. Note the unique generated Ticket ID (e.g. `TCK-20261120-A1B2`).
7. Click the ticket number to view the conversation modal.
8. Type a follow-up message and click **Send Reply**.
9. Click **Close Ticket** to verify ticket closure. Notice the reply box is disabled with a reopen prompt.
10. Click **Reopen Ticket** to restore the active conversation.

### 4. Testing Admin Support Oversight Flow:
1. Log out and log in with your administrator account.
2. In the top navigation bar, click **Support** or in the admin sidebar click **Support Management**.
3. Verify the **5 Summary Metric Cards** show accurate database counts.
4. Filter by status (`Open`), category (`Interview`), or search for the ticket number.
5. In the table row, change the **Priority** to `Urgent` and the **Assignee** to an admin.
6. Click **Conversation** to open the ticket modal.
7. Type an official reply (e.g., *"We have reviewed your camera settings and reset your interview token."*) and click **Send Official Reply**.
8. Click **✓ Resolve** to mark the ticket as resolved.

### 5. Testing Copilot Chatbot Entry Point:
1. Log in as a candidate and open the SkillSphere Copilot floating widget in the bottom-right corner.
2. Type: `"I have a problem with my application"` or `"Contact support"`.
3. The chatbot will provide platform guidance and a direct link: **Go to Help & Support →**.
4. Clicking the link takes you directly to `/support`.
