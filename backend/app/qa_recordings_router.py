"""SkillSphere QA Test Session Screen Recording API Router.

Provides endpoints for uploading, listing, streaming, downloading,
and deleting QA test session screen recordings.
Guarded by recruiter and admin role authorization.
"""
from __future__ import annotations

from datetime import datetime
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api import require_roles
from app.core.security import utc_now
from app.database import get_db
from app.models import User
from app.qa_recordings_service import (
    QA_RECORDINGS_DIR,
    create_qa_recording,
    delete_qa_recording,
    get_qa_recording_by_id,
    list_qa_recordings,
    save_recording_file,
    serialize_qa_recording,
)

qa_recordings_router = APIRouter(prefix="/api/qa-recordings", tags=["QA Screen Recordings"])


class LocalMetadataRequest(BaseModel):
    title: str | None = None
    session_name: str = Field(..., description="Name of the QA test session")
    module_name: str = Field(..., description="Associated module under test")
    test_result: str = Field("Pass", description="Test outcome: Pass, Fail, Blocked, In Progress")
    test_date: str | None = None
    duration_seconds: int = 0
    file_name: str | None = None
    file_size_bytes: int = 0
    notes: str | None = None


@qa_recordings_router.get("", response_model=list[dict[str, Any]])
def get_recordings(
    module_name: str | None = Query(None, description="Filter by module"),
    test_result: str | None = Query(None, description="Filter by test result"),
    search: str | None = Query(None, description="Keyword search in title, session, module, notes"),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("recruiter", "admin")),
) -> list[dict[str, Any]]:
    """List QA screen recordings with optional filtering. Restricted to Recruiters and Admins."""
    recordings = list_qa_recordings(
        db,
        module_name=module_name,
        test_result=test_result,
        search=search,
        limit=limit,
        offset=offset,
    )
    return [serialize_qa_recording(r) for r in recordings]


@qa_recordings_router.post("/upload", response_model=dict[str, Any], status_code=status.HTTP_201_CREATED)
async def upload_recording(
    file: UploadFile = File(...),
    session_name: str = Form("QA Test Session"),
    module_name: str = Form("General QA Audit"),
    test_result: str = Form("Pass"),
    title: str = Form(""),
    test_date: str = Form(""),
    duration_seconds: int = Form(0),
    notes: str = Form(""),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("recruiter", "admin")),
) -> dict[str, Any]:
    """Upload a QA screen recording video and associate metadata. Restricted to Recruiters and Admins."""
    if not file or not file.filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A valid video file is required.",
        )

    safe_name, file_path, file_size, mime_type = save_recording_file(file)

    parsed_date = None
    if test_date and test_date.strip():
        try:
            parsed_date = datetime.fromisoformat(test_date.strip().replace("Z", "+00:00"))
        except ValueError:
            parsed_date = utc_now()
    else:
        parsed_date = utc_now()

    if not title or not title.strip():
        title = f"{module_name} - {session_name}"

    recording = create_qa_recording(
        db,
        title=title,
        session_name=session_name,
        module_name=module_name,
        test_date=parsed_date,
        test_result=test_result,
        duration_seconds=duration_seconds,
        notes=notes,
        storage_type="server",
        file_name=file.filename or safe_name,
        file_path=file_path,
        file_size_bytes=file_size,
        mime_type=mime_type,
        user_id=current_user.id,
    )

    return serialize_qa_recording(recording)


@qa_recordings_router.post("/local-metadata", response_model=dict[str, Any], status_code=status.HTTP_201_CREATED)
def record_local_metadata(
    payload: LocalMetadataRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("recruiter", "admin")),
) -> dict[str, Any]:
    """Record QA test session metadata for recordings saved to local client disk."""
    parsed_date = None
    if payload.test_date and payload.test_date.strip():
        try:
            parsed_date = datetime.fromisoformat(payload.test_date.strip().replace("Z", "+00:00"))
        except ValueError:
            parsed_date = utc_now()
    else:
        parsed_date = utc_now()

    title = payload.title
    if not title or not title.strip():
        title = f"{payload.module_name} - {payload.session_name}"

    recording = create_qa_recording(
        db,
        title=title,
        session_name=payload.session_name,
        module_name=payload.module_name,
        test_date=parsed_date,
        test_result=payload.test_result,
        duration_seconds=payload.duration_seconds,
        notes=payload.notes,
        storage_type="local",
        file_name=payload.file_name,
        file_path=None,
        file_size_bytes=payload.file_size_bytes,
        mime_type="video/webm",
        user_id=current_user.id,
    )

    return serialize_qa_recording(recording)


@qa_recordings_router.get("/{recording_id}", response_model=dict[str, Any])
def get_recording(
    recording_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("recruiter", "admin")),
) -> dict[str, Any]:
    """Retrieve details of a single QA recording."""
    recording = get_qa_recording_by_id(db, recording_id)
    if not recording:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="QA recording not found.",
        )
    return serialize_qa_recording(recording)


@qa_recordings_router.get("/{recording_id}/stream")
def stream_recording(
    recording_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("recruiter", "admin")),
) -> FileResponse:
    """Stream a QA recording video for in-browser playback."""
    recording = get_qa_recording_by_id(db, recording_id)
    if not recording or not recording.file_path:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="QA recording or video file not found.",
        )

    file_path = Path(recording.file_path).resolve()
    if not file_path.is_file() or not str(file_path).startswith(str(QA_RECORDINGS_DIR.resolve())):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Recording video file is missing or inaccessible.",
        )

    return FileResponse(
        path=str(file_path),
        media_type=recording.mime_type or "video/webm",
        headers={"Accept-Ranges": "bytes", "Content-Disposition": "inline"},
    )


@qa_recordings_router.get("/{recording_id}/download")
def download_recording(
    recording_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("recruiter", "admin")),
) -> FileResponse:
    """Download a QA recording video file."""
    recording = get_qa_recording_by_id(db, recording_id)
    if not recording or not recording.file_path:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="QA recording or video file not found.",
        )

    file_path = Path(recording.file_path).resolve()
    if not file_path.is_file() or not str(file_path).startswith(str(QA_RECORDINGS_DIR.resolve())):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Recording video file is missing or inaccessible.",
        )

    download_filename = recording.file_name or f"qa_recording_{recording.id}.webm"
    return FileResponse(
        path=str(file_path),
        media_type="application/octet-stream",
        filename=download_filename,
    )


@qa_recordings_router.delete("/{recording_id}")
def remove_recording(
    recording_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("recruiter", "admin")),
) -> dict[str, Any]:
    """Delete a QA recording record and remove its video file from storage."""
    deleted = delete_qa_recording(db, recording_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="QA recording not found or already deleted.",
        )
    return {"success": True, "message": "QA recording deleted successfully."}
