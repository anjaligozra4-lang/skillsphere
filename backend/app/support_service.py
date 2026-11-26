import logging
from datetime import datetime, timezone
from pathlib import Path
import secrets
from typing import Any
from uuid import uuid4

from fastapi import HTTPException, UploadFile
from sqlalchemy import desc, func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.core.security import isoformat_utc, utc_now
from app.models import (
    Candidate,
    SupportTicket,
    SupportTicketMessage,
    User,
    VALID_SUPPORT_CATEGORIES,
    VALID_SUPPORT_PRIORITIES,
    VALID_SUPPORT_STATUSES,
)
from app.notification_service import record_candidate_notification

logger = logging.getLogger("skillsphere.support")

# ------------------------------------------------------------------------------
# Storage and Upload Configuration
# ------------------------------------------------------------------------------
BACKEND_DIR = Path(__file__).resolve().parents[1]
SUPPORT_UPLOAD_DIR = BACKEND_DIR / "uploads" / "support_attachments"

ALLOWED_ATTACHMENT_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".pdf"}
ALLOWED_ATTACHMENT_MIME = {
    "image/jpeg": {".jpg", ".jpeg"},
    "image/png": {".png"},
    "image/webp": {".webp"},
    "application/pdf": {".pdf"},
}
MAX_ATTACHMENT_SIZE = 5 * 1024 * 1024  # 5 MB


def validate_and_save_support_attachment(
    file: UploadFile | None,
    ticket_id: int | None = None,
) -> dict[str, Any] | None:
    """
    Strictly validates and saves a support attachment.
    Enforces MIME type, extension match, magic byte signatures, and size limits.
    Prevents path traversal by persisting strictly under a secure UUID filename.
    """
    if file is None or not file.filename:
        return None

    content_type = (file.content_type or "").lower().strip()
    if content_type not in ALLOWED_ATTACHMENT_MIME:
        raise HTTPException(
            status_code=415,
            detail="Attachment must be an image (PNG, JPG, WEBP) or a PDF document.",
        )

    ext = Path(file.filename).suffix.lower()
    if ext not in ALLOWED_ATTACHMENT_MIME[content_type]:
        raise HTTPException(
            status_code=415,
            detail="File extension does not match the uploaded MIME type.",
        )

    # Read data safely
    data = file.file.read(MAX_ATTACHMENT_SIZE + 1)
    if len(data) > MAX_ATTACHMENT_SIZE:
        raise HTTPException(
            status_code=413,
            detail="Attachment must not exceed 5 MB.",
        )
    if not data:
        raise HTTPException(
            status_code=422,
            detail="The selected attachment file is empty.",
        )

    # Magic byte signature verification
    signatures = {
        "application/pdf": data.startswith(b"%PDF-"),
        "image/jpeg": data.startswith(b"\xff\xd8\xff"),
        "image/png": data.startswith(b"\x89PNG\r\n\x1a\n"),
        "image/webp": len(data) >= 12 and data.startswith(b"RIFF") and data[8:12] == b"WEBP",
    }
    if not signatures.get(content_type, False):
        raise HTTPException(
            status_code=415,
            detail="File content does not match the selected file type.",
        )

    SUPPORT_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    stored_filename = f"tck_{uuid4().hex[:16]}{ext}"
    dest_path = SUPPORT_UPLOAD_DIR / stored_filename
    dest_path.write_bytes(data)

    safe_original_name = Path(file.filename).name[:250]
    # URL will be authenticated via /api/support/tickets/{ticket_id}/attachments/{stored_filename}
    return {
        "filename": safe_original_name,
        "stored_filename": stored_filename,
        "mime_type": content_type,
        "file_size": len(data),
    }


def generate_ticket_number(db: Session) -> str:
    """Generate a unique ticket number: TCK-YYYYMMDD-XXXX."""
    date_str = datetime.now(timezone.utc).strftime("%Y%m%d")
    for _ in range(10):
        code = secrets.token_hex(2).upper()
        candidate_num = f"TCK-{date_str}-{code}"
        exists = db.scalar(
            select(func.count(SupportTicket.id)).where(SupportTicket.ticket_number == candidate_num)
        )
        if not exists:
            return candidate_num
    # Fallback to UUID-based
    return f"TCK-{date_str}-{uuid4().hex[:6].upper()}"


# ------------------------------------------------------------------------------
# Serializers
# ------------------------------------------------------------------------------
def serialize_ticket_message(msg: SupportTicketMessage) -> dict[str, Any]:
    attachment = None
    if msg.attachment_stored_filename:
        attachment = {
            "filename": msg.attachment_filename or msg.attachment_stored_filename,
            "stored_filename": msg.attachment_stored_filename,
            "url": f"/api/support/tickets/{msg.ticket_id}/attachments/{msg.attachment_stored_filename}",
            "mime_type": msg.attachment_mime_type,
            "file_size": msg.attachment_file_size,
        }

    return {
        "id": msg.id,
        "ticket_id": msg.ticket_id,
        "sender_id": msg.sender_id,
        "sender_role": msg.sender_role,
        "sender_name": msg.sender.full_name if msg.sender else "Support User",
        "sender_email": msg.sender.email if msg.sender else "",
        "message": msg.message,
        "attachment": attachment,
        "created_at": isoformat_utc(msg.created_at),
    }


def serialize_support_ticket(
    ticket: SupportTicket,
    include_messages: bool = False,
) -> dict[str, Any]:
    attachment = None
    if ticket.attachment_stored_filename:
        attachment = {
            "filename": ticket.attachment_filename or ticket.attachment_stored_filename,
            "stored_filename": ticket.attachment_stored_filename,
            "url": f"/api/support/tickets/{ticket.id}/attachments/{ticket.attachment_stored_filename}",
            "mime_type": ticket.attachment_mime_type,
            "file_size": ticket.attachment_file_size,
        }

    data: dict[str, Any] = {
        "id": ticket.id,
        "ticket_number": ticket.ticket_number,
        "user_id": ticket.user_id,
        "user_role": ticket.user_role,
        "user_name": ticket.user.full_name if ticket.user else "User",
        "user_email": ticket.user.email if ticket.user else "",
        "subject": ticket.subject,
        "category": ticket.category,
        "description": ticket.description,
        "priority": ticket.priority,
        "status": ticket.status,
        "assigned_admin_id": ticket.assigned_admin_id,
        "assigned_admin_name": ticket.assigned_admin.full_name if ticket.assigned_admin else None,
        "assigned_admin_email": ticket.assigned_admin.email if ticket.assigned_admin else None,
        "attachment": attachment,
        "created_at": isoformat_utc(ticket.created_at),
        "updated_at": isoformat_utc(ticket.updated_at),
        "resolved_at": isoformat_utc(ticket.resolved_at) if ticket.resolved_at else None,
        "closed_at": isoformat_utc(ticket.closed_at) if ticket.closed_at else None,
        "messages_count": len(ticket.messages) if ticket.messages is not None else 0,
    }

    if include_messages:
        data["messages"] = [serialize_ticket_message(m) for m in (ticket.messages or [])]

    return data


# ------------------------------------------------------------------------------
# Core Service Logic
# ------------------------------------------------------------------------------
def create_support_ticket(
    db: Session,
    user: User,
    subject: str,
    category: str,
    description: str,
    priority: str = "medium",
    file: UploadFile | None = None,
) -> SupportTicket:
    """Create a new support ticket and send initial confirmation."""
    clean_subject = (subject or "").strip()
    clean_category = (category or "").strip()
    clean_description = (description or "").strip()
    clean_priority = (priority or "medium").strip().lower()

    if not clean_subject or len(clean_subject) < 3:
        raise HTTPException(status_code=422, detail="Subject must be at least 3 characters long.")
    if len(clean_subject) > 255:
        raise HTTPException(status_code=422, detail="Subject must not exceed 255 characters.")

    if clean_category not in VALID_SUPPORT_CATEGORIES:
        raise HTTPException(
            status_code=422,
            detail=f"Invalid category '{clean_category}'. Allowed: {', '.join(VALID_SUPPORT_CATEGORIES)}",
        )

    if not clean_description or len(clean_description) < 10:
        raise HTTPException(
            status_code=422,
            detail="Problem description must be at least 10 characters long.",
        )

    if clean_priority not in VALID_SUPPORT_PRIORITIES:
        clean_priority = "medium"

    attachment_meta = validate_and_save_support_attachment(file)

    ticket_num = generate_ticket_number(db)
    now = utc_now()

    ticket = SupportTicket(
        ticket_number=ticket_num,
        user_id=user.id,
        user_role=user.role,
        subject=clean_subject,
        category=clean_category,
        description=clean_description,
        priority=clean_priority,
        status="open",
        attachment_filename=attachment_meta["filename"] if attachment_meta else None,
        attachment_stored_filename=attachment_meta["stored_filename"] if attachment_meta else None,
        attachment_mime_type=attachment_meta["mime_type"] if attachment_meta else None,
        attachment_file_size=attachment_meta["file_size"] if attachment_meta else None,
        attachment_url=None,  # Generated dynamically with ticket id
        created_at=now,
        updated_at=now,
    )
    db.add(ticket)
    db.flush()

    if attachment_meta:
        ticket.attachment_url = f"/api/support/tickets/{ticket.id}/attachments/{ticket.attachment_stored_filename}"

    db.commit()
    db.refresh(ticket)

    # In-app notification for candidates
    if user.role == "candidate":
        cand = db.scalar(select(Candidate).where(Candidate.user_id == user.id))
        if cand:
            record_candidate_notification(
                db=db,
                candidate_id=cand.id,
                title="Support Ticket Created",
                message=f"Your ticket #{ticket.ticket_number} ('{ticket.subject}') has been submitted. Our support team will review it shortly.",
                notification_type="support_ticket",
                link="/support",
                commit=True,
            )

    logger.info("Created support ticket %s for user %d (%s)", ticket.ticket_number, user.id, user.role)
    return ticket


def list_user_tickets(
    db: Session,
    user: User,
    status: str | None = None,
    category: str | None = None,
    search: str | None = None,
    page: int = 1,
    limit: int = 10,
) -> dict[str, Any]:
    """Retrieve tickets created by the authenticated user with filtering and pagination."""
    page = max(1, page)
    limit = max(1, min(limit, 50))
    offset = (page - 1) * limit

    stmt = (
        select(SupportTicket)
        .options(joinedload(SupportTicket.user), joinedload(SupportTicket.assigned_admin))
        .where(SupportTicket.user_id == user.id)
    )

    if status and status.lower() != "all":
        stmt = stmt.where(SupportTicket.status == status.lower())

    if category and category.lower() != "all":
        stmt = stmt.where(SupportTicket.category == category)

    if search:
        search_pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                SupportTicket.ticket_number.ilike(search_pattern),
                SupportTicket.subject.ilike(search_pattern),
                SupportTicket.description.ilike(search_pattern),
            )
        )

    # Count total
    count_stmt = select(func.count(SupportTicket.id)).where(SupportTicket.user_id == user.id)
    if status and status.lower() != "all":
        count_stmt = count_stmt.where(SupportTicket.status == status.lower())
    if category and category.lower() != "all":
        count_stmt = count_stmt.where(SupportTicket.category == category)
    if search:
        search_pattern = f"%{search.strip()}%"
        count_stmt = count_stmt.where(
            or_(
                SupportTicket.ticket_number.ilike(search_pattern),
                SupportTicket.subject.ilike(search_pattern),
                SupportTicket.description.ilike(search_pattern),
            )
        )
    total = db.scalar(count_stmt) or 0

    items = db.scalars(
        stmt.order_by(desc(SupportTicket.updated_at), desc(SupportTicket.id)).offset(offset).limit(limit)
    ).all()

    total_pages = (total + limit - 1) // limit if total > 0 else 1

    return {
        "items": [serialize_support_ticket(t) for t in items],
        "total": total,
        "page": page,
        "limit": limit,
        "total_pages": total_pages,
    }


def get_ticket_detail(
    db: Session,
    ticket_id: int,
    user: User,
) -> dict[str, Any]:
    """Fetch ticket details and full conversation history with strict ownership checks."""
    ticket = db.scalar(
        select(SupportTicket)
        .options(
            joinedload(SupportTicket.user),
            joinedload(SupportTicket.assigned_admin),
            joinedload(SupportTicket.messages).joinedload(SupportTicketMessage.sender),
        )
        .where(SupportTicket.id == ticket_id)
    )
    if not ticket:
        raise HTTPException(status_code=404, detail="Support ticket not found.")

    if user.role != "admin" and ticket.user_id != user.id:
        raise HTTPException(status_code=403, detail="You do not have permission to access this ticket.")

    return serialize_support_ticket(ticket, include_messages=True)


def add_ticket_message(
    db: Session,
    ticket_id: int,
    user: User,
    message_text: str,
    file: UploadFile | None = None,
) -> dict[str, Any]:
    """Add a message/reply to an existing ticket."""
    ticket = db.scalar(
        select(SupportTicket)
        .options(joinedload(SupportTicket.user))
        .where(SupportTicket.id == ticket_id)
    )
    if not ticket:
        raise HTTPException(status_code=404, detail="Support ticket not found.")

    if user.role != "admin" and ticket.user_id != user.id:
        raise HTTPException(status_code=403, detail="You do not have permission to reply to this ticket.")

    if ticket.status == "closed":
        raise HTTPException(
            status_code=400,
            detail="This ticket is closed and does not accept new replies. Please reopen the ticket first.",
        )

    clean_message = (message_text or "").strip()
    if not clean_message:
        raise HTTPException(status_code=422, detail="Message cannot be empty.")
    if len(clean_message) > 5000:
        raise HTTPException(status_code=422, detail="Message must not exceed 5000 characters.")

    attachment_meta = validate_and_save_support_attachment(file, ticket_id=ticket.id)
    now = utc_now()

    msg = SupportTicketMessage(
        ticket_id=ticket.id,
        sender_id=user.id,
        sender_role=user.role,
        message=clean_message,
        attachment_filename=attachment_meta["filename"] if attachment_meta else None,
        attachment_stored_filename=attachment_meta["stored_filename"] if attachment_meta else None,
        attachment_mime_type=attachment_meta["mime_type"] if attachment_meta else None,
        attachment_file_size=attachment_meta["file_size"] if attachment_meta else None,
        attachment_url=None,
        created_at=now,
    )
    db.add(msg)
    db.flush()

    if attachment_meta:
        msg.attachment_url = f"/api/support/tickets/{ticket.id}/attachments/{msg.attachment_stored_filename}"

    # Auto-transition: If admin replies to an 'open' ticket, move to 'in_progress'
    if user.role == "admin" and ticket.status == "open":
        ticket.status = "in_progress"

    ticket.updated_at = now
    db.commit()
    db.refresh(msg)
    db.refresh(ticket)

    # Notify ticket owner if admin replied
    if user.role == "admin" and ticket.user_role == "candidate":
        cand = db.scalar(select(Candidate).where(Candidate.user_id == ticket.user_id))
        if cand:
            record_candidate_notification(
                db=db,
                candidate_id=cand.id,
                title="Support Ticket Update",
                message=f"Administrator replied to ticket #{ticket.ticket_number}: {clean_message[:80]}...",
                notification_type="support_ticket",
                link="/support",
                commit=True,
            )

    return {
        "message": serialize_ticket_message(msg),
        "ticket_status": ticket.status,
        "updated_at": isoformat_utc(ticket.updated_at),
    }


def close_ticket(
    db: Session,
    ticket_id: int,
    user: User,
) -> dict[str, Any]:
    """Close a support ticket (user or admin)."""
    ticket = db.scalar(select(SupportTicket).where(SupportTicket.id == ticket_id))
    if not ticket:
        raise HTTPException(status_code=404, detail="Support ticket not found.")

    if user.role != "admin" and ticket.user_id != user.id:
        raise HTTPException(status_code=403, detail="You do not have permission to close this ticket.")

    now = utc_now()
    ticket.status = "closed"
    ticket.closed_at = now
    ticket.updated_at = now
    db.commit()
    db.refresh(ticket)

    return serialize_support_ticket(ticket)


def reopen_ticket(
    db: Session,
    ticket_id: int,
    user: User,
) -> dict[str, Any]:
    """Reopen a resolved or closed ticket."""
    ticket = db.scalar(select(SupportTicket).where(SupportTicket.id == ticket_id))
    if not ticket:
        raise HTTPException(status_code=404, detail="Support ticket not found.")

    if user.role != "admin" and ticket.user_id != user.id:
        raise HTTPException(status_code=403, detail="You do not have permission to reopen this ticket.")

    now = utc_now()
    ticket.status = "in_progress"
    ticket.closed_at = None
    ticket.resolved_at = None
    ticket.updated_at = now
    db.commit()
    db.refresh(ticket)

    return serialize_support_ticket(ticket)


def update_ticket_status(
    db: Session,
    ticket_id: int,
    user: User,
    new_status: str,
) -> dict[str, Any]:
    """Admin-controlled status transition with timestamp management."""
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Only administrators can update ticket status.")

    clean_status = (new_status or "").strip().lower()
    if clean_status not in VALID_SUPPORT_STATUSES:
        raise HTTPException(
            status_code=422,
            detail=f"Invalid status '{clean_status}'. Allowed: {', '.join(VALID_SUPPORT_STATUSES)}",
        )

    ticket = db.scalar(select(SupportTicket).where(SupportTicket.id == ticket_id))
    if not ticket:
        raise HTTPException(status_code=404, detail="Support ticket not found.")

    now = utc_now()
    ticket.status = clean_status
    ticket.updated_at = now

    if clean_status == "resolved":
        ticket.resolved_at = now
        ticket.closed_at = None
    elif clean_status == "closed":
        ticket.closed_at = now
    elif clean_status in ("open", "in_progress"):
        ticket.closed_at = None
        ticket.resolved_at = None

    db.commit()
    db.refresh(ticket)

    # Notify candidate if status reached resolved or closed
    if ticket.user_role == "candidate" and clean_status in ("resolved", "closed"):
        cand = db.scalar(select(Candidate).where(Candidate.user_id == ticket.user_id))
        if cand:
            record_candidate_notification(
                db=db,
                candidate_id=cand.id,
                title=f"Support Ticket {clean_status.capitalize()}",
                message=f"Your support ticket #{ticket.ticket_number} ('{ticket.subject}') has been marked as {clean_status}.",
                notification_type="support_ticket",
                link="/support",
                commit=True,
            )

    return serialize_support_ticket(ticket)


def update_ticket_priority(
    db: Session,
    ticket_id: int,
    user: User,
    new_priority: str,
) -> dict[str, Any]:
    """Admin-controlled priority change."""
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Only administrators can update ticket priority.")

    clean_priority = (new_priority or "").strip().lower()
    if clean_priority not in VALID_SUPPORT_PRIORITIES:
        raise HTTPException(
            status_code=422,
            detail=f"Invalid priority '{clean_priority}'. Allowed: {', '.join(VALID_SUPPORT_PRIORITIES)}",
        )

    ticket = db.scalar(select(SupportTicket).where(SupportTicket.id == ticket_id))
    if not ticket:
        raise HTTPException(status_code=404, detail="Support ticket not found.")

    ticket.priority = clean_priority
    ticket.updated_at = utc_now()
    db.commit()
    db.refresh(ticket)

    return serialize_support_ticket(ticket)


def assign_ticket_admin(
    db: Session,
    ticket_id: int,
    user: User,
    admin_id: int | None,
) -> dict[str, Any]:
    """Admin-controlled ticket assignment."""
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Only administrators can assign tickets.")

    ticket = db.scalar(select(SupportTicket).where(SupportTicket.id == ticket_id))
    if not ticket:
        raise HTTPException(status_code=404, detail="Support ticket not found.")

    if admin_id is not None:
        target_admin = db.scalar(select(User).where(User.id == admin_id, User.role == "admin"))
        if not target_admin:
            raise HTTPException(status_code=404, detail="Target administrator user not found.")
        ticket.assigned_admin_id = target_admin.id
    else:
        ticket.assigned_admin_id = None

    ticket.updated_at = utc_now()
    db.commit()
    db.refresh(ticket)

    return serialize_support_ticket(ticket)


def list_admin_tickets(
    db: Session,
    status: str | None = None,
    category: str | None = None,
    priority: str | None = None,
    user_role: str | None = None,
    search: str | None = None,
    page: int = 1,
    limit: int = 15,
) -> dict[str, Any]:
    """Admin endpoint to list, filter, search, and paginate all platform tickets."""
    page = max(1, page)
    limit = max(1, min(limit, 100))
    offset = (page - 1) * limit

    stmt = (
        select(SupportTicket)
        .join(SupportTicket.user)
        .options(joinedload(SupportTicket.user), joinedload(SupportTicket.assigned_admin))
    )

    if status and status.lower() != "all":
        stmt = stmt.where(SupportTicket.status == status.lower())

    if category and category.lower() != "all":
        stmt = stmt.where(SupportTicket.category == category)

    if priority and priority.lower() != "all":
        stmt = stmt.where(SupportTicket.priority == priority.lower())

    if user_role and user_role.lower() != "all":
        stmt = stmt.where(SupportTicket.user_role == user_role.lower())

    if search:
        search_pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                SupportTicket.ticket_number.ilike(search_pattern),
                SupportTicket.subject.ilike(search_pattern),
                SupportTicket.description.ilike(search_pattern),
                User.email.ilike(search_pattern),
                User.full_name.ilike(search_pattern),
            )
        )

    # Count
    count_stmt = select(func.count(SupportTicket.id)).join(SupportTicket.user)
    if status and status.lower() != "all":
        count_stmt = count_stmt.where(SupportTicket.status == status.lower())
    if category and category.lower() != "all":
        count_stmt = count_stmt.where(SupportTicket.category == category)
    if priority and priority.lower() != "all":
        count_stmt = count_stmt.where(SupportTicket.priority == priority.lower())
    if user_role and user_role.lower() != "all":
        count_stmt = count_stmt.where(SupportTicket.user_role == user_role.lower())
    if search:
        search_pattern = f"%{search.strip()}%"
        count_stmt = count_stmt.where(
            or_(
                SupportTicket.ticket_number.ilike(search_pattern),
                SupportTicket.subject.ilike(search_pattern),
                SupportTicket.description.ilike(search_pattern),
                User.email.ilike(search_pattern),
                User.full_name.ilike(search_pattern),
            )
        )
    total = db.scalar(count_stmt) or 0

    items = db.scalars(
        stmt.order_by(desc(SupportTicket.updated_at), desc(SupportTicket.id)).offset(offset).limit(limit)
    ).all()

    total_pages = (total + limit - 1) // limit if total > 0 else 1

    return {
        "items": [serialize_support_ticket(t) for t in items],
        "total": total,
        "page": page,
        "limit": limit,
        "total_pages": total_pages,
    }


def get_admin_support_metrics(db: Session) -> dict[str, int]:
    """Retrieve verified summary metric counts reflecting actual database records."""
    total = db.scalar(select(func.count(SupportTicket.id))) or 0
    open_count = db.scalar(select(func.count(SupportTicket.id)).where(SupportTicket.status == "open")) or 0
    in_progress_count = db.scalar(select(func.count(SupportTicket.id)).where(SupportTicket.status == "in_progress")) or 0
    resolved_count = db.scalar(select(func.count(SupportTicket.id)).where(SupportTicket.status == "resolved")) or 0
    closed_count = db.scalar(select(func.count(SupportTicket.id)).where(SupportTicket.status == "closed")) or 0
    urgent_count = db.scalar(
        select(func.count(SupportTicket.id)).where(
            SupportTicket.priority == "urgent",
            SupportTicket.status.in_(("open", "in_progress")),
        )
    ) or 0

    return {
        "total_tickets": total,
        "open_tickets": open_count,
        "in_progress_tickets": in_progress_count,
        "resolved_tickets": resolved_count,
        "closed_tickets": closed_count,
        "urgent_tickets": urgent_count,
    }


def list_admin_staff(db: Session) -> list[dict[str, Any]]:
    """List administrative users available for ticket assignment."""
    admins = db.scalars(
        select(User).where(User.role == "admin", User.is_active.is_(True)).order_by(User.full_name.asc())
    ).all()
    return [{"id": a.id, "full_name": a.full_name, "email": a.email} for a in admins]


def get_attachment_file_path(
    db: Session,
    ticket_id: int,
    stored_filename: str,
    user: User,
) -> tuple[Path, str]:
    """
    Safely resolves local attachment file path.
    Enforces authorization: user must be admin or the ticket owner.
    Prevents path traversal.
    """
    ticket = db.scalar(select(SupportTicket).where(SupportTicket.id == ticket_id))
    if not ticket:
        raise HTTPException(status_code=404, detail="Support ticket not found.")

    if user.role != "admin" and ticket.user_id != user.id:
        raise HTTPException(status_code=403, detail="Access denied.")

    safe_name = Path(stored_filename).name
    target_path = SUPPORT_UPLOAD_DIR / safe_name

    # Path traversal check
    try:
        resolved_path = target_path.resolve()
        resolved_dir = SUPPORT_UPLOAD_DIR.resolve()
        if not str(resolved_path).startswith(str(resolved_dir)):
            raise HTTPException(status_code=400, detail="Invalid attachment path.")
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid attachment path.")

    if not target_path.is_file():
        raise HTTPException(status_code=404, detail="Attachment file not found.")

    # Determine MIME type
    ext = target_path.suffix.lower()
    mime = "application/octet-stream"
    for m, exts in ALLOWED_ATTACHMENT_MIME.items():
        if ext in exts:
            mime = m
            break

    return target_path, mime
