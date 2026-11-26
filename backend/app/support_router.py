import logging
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import (
    User,
    VALID_SUPPORT_CATEGORIES,
    VALID_SUPPORT_PRIORITIES,
    VALID_SUPPORT_STATUSES,
)
from app.api import current_user, require_roles
from app import support_service

logger = logging.getLogger("skillsphere.support_router")

support_router = APIRouter(prefix="/api/support", tags=["Help & Support"])


# ------------------------------------------------------------------------------
# Request Schemas
# ------------------------------------------------------------------------------
class CreateTicketBody(BaseModel):
    subject: str = Field(..., min_length=3, max_length=255)
    category: str = Field(...)
    description: str = Field(..., min_length=10)
    priority: str = Field(default="medium")


class MessageBody(BaseModel):
    message: str = Field(..., min_length=1, max_length=5000)


class StatusUpdateBody(BaseModel):
    status: str = Field(...)


class PriorityUpdateBody(BaseModel):
    priority: str = Field(...)


class AssignAdminBody(BaseModel):
    assigned_admin_id: int | None = None


# ------------------------------------------------------------------------------
# User Support Endpoints (Candidate, Recruiter, Admin)
# ------------------------------------------------------------------------------
@support_router.get("/categories")
def get_support_categories() -> dict[str, Any]:
    """Return platform ticket categories and priorities."""
    return {
        "categories": list(VALID_SUPPORT_CATEGORIES),
        "priorities": list(VALID_SUPPORT_PRIORITIES),
        "statuses": list(VALID_SUPPORT_STATUSES),
    }


@support_router.post("/tickets")
async def create_ticket_endpoint(
    request: Request,
    current_user: User = Depends(require_roles("candidate", "recruiter", "admin")),
    db: Session = Depends(get_db),
):
    """
    Create a new support ticket.
    Supports both multipart/form-data (with file upload) and application/json.
    Strictly derives identity from the authenticated session.
    """
    content_type = request.headers.get("content-type", "")

    if "multipart/form-data" in content_type:
        form = await request.form()
        subject = form.get("subject", "")
        category = form.get("category", "")
        description = form.get("description", "")
        priority = form.get("priority", "medium")
        uploaded_file = form.get("file")
        if not hasattr(uploaded_file, "filename") or not getattr(uploaded_file, "filename", None):
            uploaded_file = None
    else:
        try:
            body = await request.json()
        except Exception:
            raise HTTPException(status_code=400, detail="Invalid request body.")
        subject = body.get("subject", "")
        category = body.get("category", "")
        description = body.get("description", "")
        priority = body.get("priority", "medium")
        uploaded_file = None

    ticket = support_service.create_support_ticket(
        db=db,
        user=current_user,
        subject=str(subject),
        category=str(category),
        description=str(description),
        priority=str(priority),
        file=uploaded_file,
    )
    return support_service.serialize_support_ticket(ticket, include_messages=True)


@support_router.get("/tickets")
def list_tickets_endpoint(
    status: str | None = Query(None),
    category: str | None = Query(None),
    search: str | None = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(10, ge=1, le=50),
    current_user: User = Depends(require_roles("candidate", "recruiter", "admin")),
    db: Session = Depends(get_db),
):
    """
    List tickets owned by the current logged-in user.
    Strict ownership filter is enforced: users only see their own tickets.
    """
    return support_service.list_user_tickets(
        db=db,
        user=current_user,
        status=status,
        category=category,
        search=search,
        page=page,
        limit=limit,
    )


@support_router.get("/tickets/{ticket_id}")
def get_ticket_endpoint(
    ticket_id: int,
    current_user: User = Depends(require_roles("candidate", "recruiter", "admin")),
    db: Session = Depends(get_db),
):
    """Get single ticket details and conversation thread with ownership validation."""
    return support_service.get_ticket_detail(db=db, ticket_id=ticket_id, user=current_user)


@support_router.post("/tickets/{ticket_id}/messages")
async def add_message_endpoint(
    ticket_id: int,
    request: Request,
    current_user: User = Depends(require_roles("candidate", "recruiter", "admin")),
    db: Session = Depends(get_db),
):
    """
    Reply to an existing ticket conversation.
    Supports both multipart/form-data (with attachment) and application/json.
    """
    content_type = request.headers.get("content-type", "")

    if "multipart/form-data" in content_type:
        form = await request.form()
        message_text = form.get("message", "")
        uploaded_file = form.get("file")
        if not hasattr(uploaded_file, "filename") or not getattr(uploaded_file, "filename", None):
            uploaded_file = None
    else:
        try:
            body = await request.json()
        except Exception:
            raise HTTPException(status_code=400, detail="Invalid request body.")
        message_text = body.get("message", "")
        uploaded_file = None

    return support_service.add_ticket_message(
        db=db,
        ticket_id=ticket_id,
        user=current_user,
        message_text=str(message_text),
        file=uploaded_file,
    )


@support_router.patch("/tickets/{ticket_id}/close")
def close_ticket_endpoint(
    ticket_id: int,
    current_user: User = Depends(require_roles("candidate", "recruiter", "admin")),
    db: Session = Depends(get_db),
):
    """Close a ticket (user or admin)."""
    return support_service.close_ticket(db=db, ticket_id=ticket_id, user=current_user)


@support_router.patch("/tickets/{ticket_id}/reopen")
def reopen_ticket_endpoint(
    ticket_id: int,
    current_user: User = Depends(require_roles("candidate", "recruiter", "admin")),
    db: Session = Depends(get_db),
):
    """Reopen a resolved or closed ticket."""
    return support_service.reopen_ticket(db=db, ticket_id=ticket_id, user=current_user)


@support_router.get("/tickets/{ticket_id}/attachments/{filename}")
def download_attachment_endpoint(
    ticket_id: int,
    filename: str,
    current_user: User = Depends(require_roles("candidate", "recruiter", "admin")),
    db: Session = Depends(get_db),
):
    """
    Secure attachment download endpoint.
    Verifies user ownership/authorization and prevents path traversal.
    """
    path, mime = support_service.get_attachment_file_path(
        db=db,
        ticket_id=ticket_id,
        stored_filename=filename,
        user=current_user,
    )
    return FileResponse(
        path=str(path),
        media_type=mime,
        filename=filename,
    )


# ------------------------------------------------------------------------------
# Admin Support Management Endpoints
# ------------------------------------------------------------------------------
@support_router.get("/admin/metrics")
def get_admin_metrics_endpoint(
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    """Retrieve verified summary metrics of all platform tickets."""
    return support_service.get_admin_support_metrics(db)


@support_router.get("/admin/tickets")
def list_admin_tickets_endpoint(
    status: str | None = Query(None),
    category: str | None = Query(None),
    priority: str | None = Query(None),
    user_role: str | None = Query(None),
    search: str | None = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(15, ge=1, le=100),
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    """Admin-only endpoint to search, filter, and review all user tickets."""
    return support_service.list_admin_tickets(
        db=db,
        status=status,
        category=category,
        priority=priority,
        user_role=user_role,
        search=search,
        page=page,
        limit=limit,
    )


@support_router.get("/admin/staff")
def list_admin_staff_endpoint(
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    """List administrative personnel available for ticket assignment."""
    return support_service.list_admin_staff(db)


@support_router.patch("/admin/tickets/{ticket_id}/status")
def update_status_endpoint(
    ticket_id: int,
    body: StatusUpdateBody,
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    """Admin status update (open, in_progress, resolved, closed)."""
    return support_service.update_ticket_status(
        db=db,
        ticket_id=ticket_id,
        user=current_user,
        new_status=body.status,
    )


@support_router.patch("/admin/tickets/{ticket_id}/priority")
def update_priority_endpoint(
    ticket_id: int,
    body: PriorityUpdateBody,
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    """Admin priority update (low, medium, high, urgent)."""
    return support_service.update_ticket_priority(
        db=db,
        ticket_id=ticket_id,
        user=current_user,
        new_priority=body.priority,
    )


@support_router.patch("/admin/tickets/{ticket_id}/assign")
def assign_ticket_endpoint(
    ticket_id: int,
    body: AssignAdminBody,
    current_user: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    """Admin ticket assignment to support staff."""
    return support_service.assign_ticket_admin(
        db=db,
        ticket_id=ticket_id,
        user=current_user,
        admin_id=body.assigned_admin_id,
    )
